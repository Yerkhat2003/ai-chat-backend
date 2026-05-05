import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from '../../src/auth/auth.service';
import { Role } from '../../src/common/enums/role.enum';

type StoredRefreshToken = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByTokenId: string | null;
  user: {
    id: string;
    email: string;
    role: Role;
  };
};

describe('AuthService integration', () => {
  const user = {
    id: 'user-1',
    email: 'user@aichat.local',
    password: '',
    role: Role.USER,
    emailVerified: true,
  };

  let usersService: any;
  let jwtService: JwtService;
  let configService: any;
  let rbacService: any;
  let prisma: any;
  let refreshStorage: StoredRefreshToken[];

  let service: AuthService;

  beforeEach(async () => {
    user.password = await bcrypt.hash('User12345!', 10);
    refreshStorage = [];

    usersService = {
      findByEmail: jest
        .fn()
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce(user),
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('access.jwt.token'),
    } as unknown as JwtService;
    configService = {
      get: jest.fn((key: string) => {
        if (key === 'REFRESH_TOKEN_EXPIRES_IN_DAYS') return '30';
        return null;
      }),
    };
    rbacService = {
      getAccessContext: jest.fn().mockResolvedValue({
        roles: ['USER'],
        permissions: [],
      }),
    };
    prisma = {
      user: {
        update: jest.fn(),
      },
      rbacRole: {
        findUnique: jest.fn(),
      },
      userRole: {
        upsert: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(({ data }) => {
          const token: StoredRefreshToken = {
            id: `rt-${refreshStorage.length + 1}`,
            userId: data.userId,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
            revokedAt: null,
            replacedByTokenId: null,
            user: {
              id: user.id,
              email: user.email,
              role: user.role,
            },
          };
          refreshStorage.push(token);
          return Promise.resolve(token);
        }),
        findUnique: jest.fn(({ where }) => {
          const byHash = refreshStorage.find((item) => item.tokenHash === where.tokenHash);
          const byId = refreshStorage.find((item) => item.id === where.id);
          return Promise.resolve(byHash ?? byId ?? null);
        }),
        update: jest.fn(({ where, data }) => {
          const token = refreshStorage.find((item) => item.id === where.id);
          if (token) {
            token.revokedAt = data.revokedAt ?? token.revokedAt;
            token.replacedByTokenId = data.replacedByTokenId ?? token.replacedByTokenId;
          }
          return Promise.resolve(token ?? null);
        }),
      },
    };

    service = new AuthService(
      usersService,
      jwtService,
      configService,
      prisma,
      rbacService,
    );
  });

  it('issues access and refresh tokens on login', async () => {
    const result = await service.login({
      email: user.email,
      password: 'User12345!',
    });

    expect(result.accessToken).toBe('access.jwt.token');
    expect(typeof result.refreshToken).toBe('string');
    expect(result.refreshToken.length).toBeGreaterThan(80);
    expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);
  });

  it('rotates refresh token and revokes previous token', async () => {
    const firstPair = await service.login({
      email: user.email,
      password: 'User12345!',
    });
    const firstStored = refreshStorage[0];

    const secondPair = await service.refresh({
      refreshToken: firstPair.refreshToken,
    });

    expect(secondPair.accessToken).toBe('access.jwt.token');
    expect(secondPair.refreshToken).not.toEqual(firstPair.refreshToken);
    expect(refreshStorage).toHaveLength(2);
    expect(firstStored.revokedAt).toBeInstanceOf(Date);
    expect(firstStored.replacedByTokenId).toBe(refreshStorage[1].id);
  });
});
