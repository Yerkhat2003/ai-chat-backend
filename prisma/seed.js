const bcrypt = require('bcrypt');
const { PrismaClient, Role } = require('@prisma/client');

const prisma = new PrismaClient();
const SUPERADMIN_EMAIL = 'elmuerto7162@gmail.com';

const PERMISSIONS = [
  { key: 'analytics.view', description: 'View admin analytics dashboard' },
  { key: 'admin.stats.view', description: 'View platform KPI and system stats' },
  { key: 'roles.view', description: 'View role catalog' },
  { key: 'roles.create', description: 'Create custom roles' },
  { key: 'roles.update', description: 'Update existing roles' },
  { key: 'roles.delete', description: 'Delete non-immutable roles' },
  { key: 'users.view', description: 'View users list and role mapping' },
  { key: 'users.roles.assign', description: 'Assign roles to users' },
  { key: 'users.roles.remove', description: 'Remove roles from users' },
  { key: 'audit.view', description: 'View audit trail of privileged actions' },
];

const SYSTEM_ROLES = [
  {
    name: 'SUPERADMIN',
    description: 'Immutable owner-level role',
    isImmutable: true,
    permissionKeys: PERMISSIONS.map((permission) => permission.key),
  },
  {
    name: 'ADMIN',
    description: 'Default admin role',
    isImmutable: false,
    permissionKeys: [
      'analytics.view',
      'admin.stats.view',
      'users.view',
      'users.roles.assign',
      'users.roles.remove',
      'roles.view',
      'audit.view',
    ],
  },
  {
    name: 'ANALYST',
    description: 'Read-only analytics role',
    isImmutable: false,
    permissionKeys: ['analytics.view', 'admin.stats.view', 'audit.view'],
  },
];

async function main() {
  const adminPassword = await bcrypt.hash('Admin12345!', 10);
  const userPassword = await bcrypt.hash('User12345!', 10);
  const superadminPassword = await bcrypt.hash('Superadmin12345!', 10);

  const permissions = [];
  for (const permission of PERMISSIONS) {
    const savedPermission = await prisma.permission.upsert({
      where: { key: permission.key },
      update: { description: permission.description },
      create: permission,
    });
    permissions.push(savedPermission);
  }

  const roleMap = new Map();
  for (const roleConfig of SYSTEM_ROLES) {
    const role = await prisma.rbacRole.upsert({
      where: { name: roleConfig.name },
      update: {
        description: roleConfig.description,
        isSystem: true,
        isImmutable: roleConfig.isImmutable,
      },
      create: {
        name: roleConfig.name,
        description: roleConfig.description,
        isSystem: true,
        isImmutable: roleConfig.isImmutable,
      },
    });
    roleMap.set(roleConfig.name, role);

    const permissionIds = permissions
      .filter((permission) => roleConfig.permissionKeys.includes(permission.key))
      .map((permission) => permission.id);

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({
        roleId: role.id,
        permissionId,
      })),
      skipDuplicates: true,
    });
  }

  await prisma.user.upsert({
    where: { email: 'admin@aichat.local' },
    update: { role: Role.ADMIN, password: adminPassword, emailVerified: true },
    create: {
      email: 'admin@aichat.local',
      password: adminPassword,
      role: Role.ADMIN,
      emailVerified: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'user@aichat.local' },
    update: { role: Role.USER, password: userPassword, emailVerified: true },
    create: {
      email: 'user@aichat.local',
      password: userPassword,
      role: Role.USER,
      emailVerified: true,
    },
  });

  const superAdmin = await prisma.user.upsert({
    where: { email: SUPERADMIN_EMAIL },
    update: {
      role: Role.SUPERADMIN,
      emailVerified: true,
    },
    create: {
      email: SUPERADMIN_EMAIL,
      password: superadminPassword,
      role: Role.SUPERADMIN,
      emailVerified: true,
    },
  });

  const superAdminRole = roleMap.get('SUPERADMIN');
  if (!superAdminRole) {
    throw new Error('SUPERADMIN role not found');
  }

  await prisma.userRole.upsert({
    where: {
      userId_roleId: {
        userId: superAdmin.id,
        roleId: superAdminRole.id,
      },
    },
    update: {},
    create: {
      userId: superAdmin.id,
      roleId: superAdminRole.id,
    },
  });

  const defaultAdminRole = roleMap.get('ADMIN');
  const defaultUser = await prisma.user.findUnique({ where: { email: 'admin@aichat.local' } });
  if (defaultAdminRole && defaultUser) {
    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: defaultUser.id,
          roleId: defaultAdminRole.id,
        },
      },
      update: {},
      create: {
        userId: defaultUser.id,
        roleId: defaultAdminRole.id,
      },
    });
  }

  console.log('Seed completed.');
  console.log('Admin: admin@aichat.local / Admin12345!');
  console.log('User: user@aichat.local / User12345!');
  console.log(`Superadmin: ${SUPERADMIN_EMAIL} / Superadmin12345!`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
