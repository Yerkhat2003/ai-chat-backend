import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import * as nodemailer from 'nodemailer';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { RbacService } from '../rbac/rbac.service';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { JwtPayload } from './types/jwt-payload.interface';

@Injectable()
export class AuthService {
  private mailTransporter: nodemailer.Transporter | null = null;
  private readonly superadminEmail = 'elmuerto7162@gmail.com';
  private readonly refreshTokenTtlMs: number;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly rbacService: RbacService,
  ) {
    const configuredDays = Number(
      this.configService.get<string>('REFRESH_TOKEN_EXPIRES_IN_DAYS') ?? '30',
    );
    const safeDays = Number.isFinite(configuredDays) && configuredDays > 0 ? configuredDays : 30;
    this.refreshTokenTtlMs = safeDays * 24 * 60 * 60 * 1000;
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.usersService.findByEmail(email);
    if (existingUser?.emailVerified) {
      throw new ConflictException('Email already exists');
    }

    const password = await bcrypt.hash(dto.password, 10);
    const verificationCode = this.generateVerificationCode();
    const verificationExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    let user;
    if (existingUser) {
      user = await this.usersService.updateByEmail(email, {
        password,
        role: this.isSuperadminEmail(email) ? Role.SUPERADMIN : existingUser.role,
        emailVerificationCode: verificationCode,
        emailVerificationExpiresAt: verificationExpiresAt,
      });
    } else {
      user = await this.usersService.create({
        email,
        password,
        role: this.isSuperadminEmail(email) ? Role.SUPERADMIN : Role.USER,
        emailVerified: false,
        emailVerificationCode: verificationCode,
        emailVerificationExpiresAt: verificationExpiresAt,
      });
    }
    await this.ensureSuperadminBootstrap(user.id, email);

    await this.sendVerificationEmail(email, verificationCode);

    return {
      message: 'Verification code sent to your email',
    };
  }

  async verifyEmail(dto: VerifyEmailDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Invalid verification request');
    }

    if (!user.emailVerificationCode || !user.emailVerificationExpiresAt) {
      throw new BadRequestException('Verification code is missing. Please register again.');
    }

    if (user.emailVerificationCode !== dto.code) {
      throw new UnauthorizedException('Invalid verification code');
    }

    if (user.emailVerificationExpiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Verification code expired');
    }

    const verifiedUser = await this.usersService.updateByEmail(email, {
      emailVerified: true,
      emailVerificationCode: null,
      emailVerificationExpiresAt: null,
    });
    await this.ensureSuperadminBootstrap(verifiedUser.id, email);

    return this.signToken(
      verifiedUser.id,
      verifiedUser.email,
      verifiedUser.role as Role,
    );
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const validPassword = await bcrypt.compare(dto.password, user.password);
    if (!validPassword) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.emailVerified) {
      throw new UnauthorizedException('Email is not verified');
    }

    await this.ensureSuperadminBootstrap(user.id, email);
    const freshUser = await this.usersService.findByEmail(email);
    if (!freshUser) {
      throw new UnauthorizedException('User not found');
    }

    return this.signToken(freshUser.id, freshUser.email, freshUser.role as Role);
  }

  async refresh(dto: RefreshTokenDto) {
    const tokenHash = this.hashRefreshToken(dto.refreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!storedToken || storedToken.revokedAt || storedToken.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Refresh token is invalid or expired');
    }

    const nextTokens = await this.signToken(
      storedToken.user.id,
      storedToken.user.email,
      storedToken.user.role as Role,
    );

    const replacementHash = this.hashRefreshToken(nextTokens.refreshToken);
    const replacement = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: replacementHash },
      select: { id: true },
    });

    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: {
        revokedAt: new Date(),
        replacedByTokenId: replacement?.id ?? null,
      },
    });

    return nextTokens;
  }

  async logout(dto: LogoutDto) {
    const tokenHash = this.hashRefreshToken(dto.refreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { id: true, revokedAt: true },
    });

    if (!storedToken) {
      return { success: true };
    }

    if (!storedToken.revokedAt) {
      await this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revokedAt: new Date() },
      });
    }

    return { success: true };
  }

  private generateVerificationCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  private async sendVerificationEmail(email: string, code: string): Promise<void> {
    const smtpHost = this.configService.get<string>('SMTP_HOST');
    const smtpPort = Number(this.configService.get<string>('SMTP_PORT') ?? '587');
    const smtpUser = this.configService.get<string>('SMTP_USER');
    const smtpPass = this.configService.get<string>('SMTP_PASS');
    const smtpFrom = this.configService.get<string>('SMTP_FROM') ?? smtpUser;

    if (!smtpHost || !smtpUser || !smtpPass || !smtpFrom) {
      throw new InternalServerErrorException(
        'SMTP settings are missing. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.',
      );
    }

    if (!this.mailTransporter) {
      this.mailTransporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });
    }

    await this.mailTransporter.sendMail({
      from: smtpFrom,
      to: email,
      subject: 'Your AI Chat verification code',
      text: `Your verification code is ${code}. It is valid for 10 minutes.`,
      html: `<p>Your verification code is <b>${code}</b>.</p><p>It is valid for 10 minutes.</p>`,
    });
  }

  private isSuperadminEmail(email: string): boolean {
    return email.trim().toLowerCase() === this.superadminEmail;
  }

  private async ensureSuperadminBootstrap(
    userId: string,
    email: string,
  ): Promise<void> {
    if (!this.isSuperadminEmail(email)) return;

    await this.prisma.user.update({
      where: { id: userId },
      data: { role: Role.SUPERADMIN },
    });

    const superadminRole = await this.prisma.rbacRole.findUnique({
      where: { name: 'SUPERADMIN' },
      select: { id: true },
    });
    if (!superadminRole) return;

    await this.prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId,
          roleId: superadminRole.id,
        },
      },
      update: {},
      create: {
        userId,
        roleId: superadminRole.id,
      },
    });
  }

  private async signToken(userId: string, email: string, role: Role) {
    const accessContext = await this.rbacService.getAccessContext(userId);
    const payload: JwtPayload = {
      sub: userId,
      email,
      role,
      roles: accessContext.roles,
      permissions: accessContext.permissions,
    };
    const accessToken = await this.jwtService.signAsync(payload);
    const refreshToken = randomBytes(64).toString('hex');
    const tokenHash = this.hashRefreshToken(refreshToken);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + this.refreshTokenTtlMs),
      },
    });
    return { accessToken, refreshToken };
  }

  private hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
