import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { AssignUserRoleDto } from './dto/assign-user-role.dto';
import { CreateRbacRoleDto } from './dto/create-rbac-role.dto';
import { UpdateRbacRoleDto } from './dto/update-rbac-role.dto';

type DailyPoint = {
  date: string;
  messages: number;
};

@Injectable()
export class AdminService {
  private readonly superadminEmail = 'elmuerto7162@gmail.com';

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getStats() {
    const [
      totalUsers,
      totalAdmins,
      totalSuperadmins,
      totalChats,
      totalMessages,
      userMessages,
      aiMessages,
      chatsWithMessageCount,
      usersWithChatCount,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'ADMIN' } }),
      this.prisma.user.count({ where: { role: 'SUPERADMIN' } }),
      this.prisma.chat.count(),
      this.prisma.message.count(),
      this.prisma.message.count({ where: { role: 'USER' } }),
      this.prisma.message.count({ where: { role: 'AI' } }),
      this.prisma.chat.findMany({
        select: {
          id: true,
          title: true,
          _count: { select: { messages: true } },
        },
      }),
      this.prisma.user.findMany({
        select: {
          id: true,
          email: true,
          _count: { select: { chats: true } },
        },
      }),
    ]);

    const now = new Date();
    const days = 7;
    const dayStart = (date: Date) => {
      const value = new Date(date);
      value.setHours(0, 0, 0, 0);
      return value;
    };

    const dateKeys: string[] = [];
    const dateStartMap = new Map<string, Date>();
    for (let i = days - 1; i >= 0; i -= 1) {
      const value = dayStart(new Date(now.getTime() - i * 24 * 60 * 60 * 1000));
      const key = value.toISOString().slice(0, 10);
      dateKeys.push(key);
      dateStartMap.set(key, value);
    }

    const fromDate = dateStartMap.get(dateKeys[0]) ?? dayStart(now);
    const recentMessages = await this.prisma.message.findMany({
      where: { createdAt: { gte: fromDate } },
      select: { createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    const grouped = new Map<string, number>();
    for (const key of dateKeys) grouped.set(key, 0);
    for (const message of recentMessages) {
      const key = dayStart(message.createdAt).toISOString().slice(0, 10);
      grouped.set(key, (grouped.get(key) ?? 0) + 1);
    }

    const dailyMessages: DailyPoint[] = dateKeys.map((key) => ({
      date: key,
      messages: grouped.get(key) ?? 0,
    }));

    const topChats = chatsWithMessageCount
      .sort((a, b) => b._count.messages - a._count.messages)
      .slice(0, 5)
      .map((chat) => ({
        id: chat.id,
        title: chat.title,
        messages: chat._count.messages,
      }));

    const topUsers = usersWithChatCount
      .sort((a, b) => b._count.chats - a._count.chats)
      .slice(0, 5)
      .map((user) => ({
        id: user.id,
        email: user.email,
        chats: user._count.chats,
      }));

    const systemHealth = Math.min(
      100,
      Math.round(
        55 +
          Math.min(25, totalUsers) +
          Math.min(10, Math.round(totalMessages / 40)) +
          Math.min(10, Math.round(totalChats / 15)),
      ),
    );

    return {
      kpis: {
        totalUsers,
        totalAdmins,
        totalSuperadmins,
        totalChats,
        totalMessages,
      },
      distributions: {
        roles: [
          { name: 'Superadmins', value: totalSuperadmins },
          { name: 'Admins', value: totalAdmins },
          {
            name: 'Users',
            value: Math.max(0, totalUsers - totalAdmins - totalSuperadmins),
          },
        ],
        messageRoles: [
          { name: 'User prompts', value: userMessages },
          { name: 'AI replies', value: aiMessages },
        ],
      },
      activity: {
        dailyMessages,
      },
      rankings: {
        topChats,
        topUsers,
      },
      systemHealth,
      generatedAt: new Date().toISOString(),
    };
  }

  getPermissions() {
    return this.prisma.permission.findMany({
      orderBy: { key: 'asc' },
    });
  }

  getRoles() {
    return this.prisma.rbacRole.findMany({
      include: {
        permissions: {
          include: {
            permission: true,
          },
        },
        users: {
          select: {
            userId: true,
          },
        },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
  }

  listUsers(search?: string) {
    return this.prisma.user.findMany({
      where: search
        ? {
            email: {
              contains: search.trim(),
              mode: 'insensitive',
            },
          }
        : undefined,
      select: {
        id: true,
        email: true,
        role: true,
        emailVerified: true,
        assignedRoles: {
          include: {
            role: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  listAuditLogs(limit?: number) {
    return this.auditService.list(limit ?? 100);
  }

  async createRole(actor: AuthUser, dto: CreateRbacRoleDto) {
    const name = dto.name.trim().toUpperCase();
    if (name === 'SUPERADMIN') {
      throw new ForbiddenException('SUPERADMIN role cannot be created manually');
    }

    const role = await this.prisma.rbacRole.create({
      data: {
        name,
        description: dto.description?.trim() || null,
      },
    });

    await this.applyRolePermissions(role.id, dto.permissionKeys);
    const createdRole = await this.getRoleById(role.id);
    await this.auditService.log({
      actorId: actor.userId,
      action: 'rbac.role.create',
      resourceType: 'rbacRole',
      resourceId: role.id,
      metadata: {
        roleName: createdRole.name,
        permissionKeys: createdRole.permissions.map(
          (relation) => relation.permission.key,
        ),
      },
    });
    return createdRole;
  }

  async updateRole(actor: AuthUser, roleId: string, dto: UpdateRbacRoleDto) {
    const role = await this.getRoleById(roleId);
    this.assertRoleMutable(role);
    this.assertCanManageRole(actor, role.name);

    if (dto.name && dto.name.trim().toUpperCase() === 'SUPERADMIN') {
      throw new ForbiddenException('SUPERADMIN role cannot be renamed');
    }

    await this.prisma.rbacRole.update({
      where: { id: roleId },
      data: {
        name: dto.name?.trim().toUpperCase(),
        description:
          dto.description === undefined ? undefined : dto.description.trim(),
      },
    });

    if (dto.permissionKeys) {
      await this.applyRolePermissions(roleId, dto.permissionKeys);
    }

    const updatedRole = await this.getRoleById(roleId);
    await this.auditService.log({
      actorId: actor.userId,
      action: 'rbac.role.update',
      resourceType: 'rbacRole',
      resourceId: roleId,
      metadata: {
        roleName: updatedRole.name,
        permissionKeys: updatedRole.permissions.map(
          (relation) => relation.permission.key,
        ),
      },
    });
    return updatedRole;
  }

  async deleteRole(actor: AuthUser, roleId: string) {
    const role = await this.getRoleById(roleId);
    this.assertRoleMutable(role);
    this.assertCanManageRole(actor, role.name);

    await this.prisma.rbacRole.delete({ where: { id: roleId } });
    await this.auditService.log({
      actorId: actor.userId,
      action: 'rbac.role.delete',
      resourceType: 'rbacRole',
      resourceId: roleId,
      metadata: {
        roleName: role.name,
      },
    });
    return { success: true };
  }

  async assignRoleToUser(
    actor: AuthUser,
    userId: string,
    dto: AssignUserRoleDto,
  ) {
    const [user, role] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.rbacRole.findUnique({ where: { id: dto.roleId } }),
    ]);

    if (!user) throw new NotFoundException('User not found');
    if (!role) throw new NotFoundException('Role not found');
    this.assertCanManageTargetUser(user);
    this.assertCanManageRole(actor, role.name);

    await this.prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: user.id,
          roleId: role.id,
        },
      },
      update: {},
      create: {
        userId: user.id,
        roleId: role.id,
      },
    });

    await this.refreshLegacyUserRole(user.id, user.email);
    const updatedUser = await this.getUserById(user.id);
    await this.auditService.log({
      actorId: actor.userId,
      action: 'rbac.userRole.assign',
      resourceType: 'user',
      resourceId: user.id,
      metadata: {
        targetEmail: user.email,
        roleName: role.name,
      },
    });
    return updatedUser;
  }

  async removeRoleFromUser(actor: AuthUser, userId: string, roleId: string) {
    const [user, role, userRole] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.rbacRole.findUnique({ where: { id: roleId } }),
      this.prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId,
            roleId,
          },
        },
      }),
    ]);

    if (!user) throw new NotFoundException('User not found');
    if (!role) throw new NotFoundException('Role not found');
    if (!userRole) throw new NotFoundException('Role assignment not found');
    this.assertCanManageTargetUser(user);
    this.assertCanManageRole(actor, role.name);

    await this.prisma.userRole.delete({
      where: {
        userId_roleId: {
          userId,
          roleId,
        },
      },
    });

    await this.refreshLegacyUserRole(user.id, user.email);
    const updatedUser = await this.getUserById(user.id);
    await this.auditService.log({
      actorId: actor.userId,
      action: 'rbac.userRole.remove',
      resourceType: 'user',
      resourceId: user.id,
      metadata: {
        targetEmail: user.email,
        roleName: role.name,
      },
    });
    return updatedUser;
  }

  private async applyRolePermissions(
    roleId: string,
    permissionKeys: string[],
  ): Promise<void> {
    const normalizedKeys = Array.from(
      new Set(permissionKeys.map((key) => key.trim()).filter(Boolean)),
    );
    if (normalizedKeys.length === 0) {
      await this.prisma.rolePermission.deleteMany({ where: { roleId } });
      return;
    }

    const permissions = await this.prisma.permission.findMany({
      where: { key: { in: normalizedKeys } },
      select: { id: true, key: true },
    });
    if (permissions.length !== normalizedKeys.length) {
      const known = new Set(permissions.map((permission) => permission.key));
      const unknown = normalizedKeys.filter((key) => !known.has(key));
      throw new BadRequestException(
        `Unknown permission keys: ${unknown.join(', ')}`,
      );
    }

    await this.prisma.rolePermission.deleteMany({ where: { roleId } });
    await this.prisma.rolePermission.createMany({
      data: permissions.map((permission) => ({
        roleId,
        permissionId: permission.id,
      })),
      skipDuplicates: true,
    });
  }

  private async refreshLegacyUserRole(userId: string, email: string) {
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId },
      include: { role: true },
    });
    const roleNames = new Set(userRoles.map((item) => item.role.name));

    let nextRole: Role = Role.USER;
    if (email.toLowerCase() === this.superadminEmail) {
      nextRole = Role.SUPERADMIN;
    } else if (roleNames.has('SUPERADMIN')) {
      nextRole = Role.SUPERADMIN;
    } else if (roleNames.has('ADMIN')) {
      nextRole = Role.ADMIN;
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { role: nextRole },
    });
  }

  private assertCanManageTargetUser(user: { email: string; role: Role }) {
    if (
      user.email.toLowerCase() === this.superadminEmail ||
      user.role === Role.SUPERADMIN
    ) {
      throw new ForbiddenException(
        'Superadmin account is immutable and cannot be modified',
      );
    }
  }

  private assertRoleMutable(role: { isImmutable: boolean; isSystem: boolean }) {
    if (role.isImmutable || role.isSystem) {
      throw new ForbiddenException('System role is immutable');
    }
  }

  private assertCanManageRole(actor: AuthUser, roleName: string) {
    const isSuperadmin = actor.role === 'SUPERADMIN';
    if (!isSuperadmin && roleName === 'SUPERADMIN') {
      throw new ForbiddenException(
        'Only superadmin can manage SUPERADMIN role',
      );
    }
  }

  private getRoleById(roleId: string) {
    return this.prisma.rbacRole.findUniqueOrThrow({
      where: { id: roleId },
      include: {
        permissions: {
          include: {
            permission: true,
          },
        },
        users: {
          select: {
            userId: true,
          },
        },
      },
    });
  }

  private getUserById(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        emailVerified: true,
        assignedRoles: {
          include: {
            role: true,
          },
        },
      },
    });
  }
}
