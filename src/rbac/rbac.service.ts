import { Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type AccessContext = {
  role: Role;
  roles: string[];
  permissions: string[];
};

const ADMIN_FALLBACK_PERMISSIONS = [
  'analytics.view',
  'admin.stats.view',
  'users.view',
  'users.roles.assign',
  'users.roles.remove',
  'roles.view',
  'audit.view',
];

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  async getAccessContext(userId: string): Promise<AccessContext> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        assignedRoles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      return { role: Role.USER, roles: [], permissions: [] };
    }

    const roleNames = user.assignedRoles.map((item) => item.role.name);
    const permissionKeys = user.assignedRoles.flatMap((item) =>
      item.role.permissions.map((relation) => relation.permission.key),
    );
    const permissionSet = new Set(permissionKeys);

    if (user.role === Role.ADMIN) {
      ADMIN_FALLBACK_PERMISSIONS.forEach((key) => permissionSet.add(key));
    }

    if (user.role === Role.SUPERADMIN) {
      const allPermissions = await this.prisma.permission.findMany({
        select: { key: true },
      });
      allPermissions.forEach((permission) => permissionSet.add(permission.key));
      roleNames.push('SUPERADMIN');
    }

    return {
      role: user.role,
      roles: Array.from(new Set(roleNames)),
      permissions: Array.from(permissionSet),
    };
  }
}
