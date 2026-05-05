import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../../src/common/guards/permissions.guard';

const buildContext = (user?: { role: 'USER' | 'ADMIN' | 'SUPERADMIN'; permissions?: string[] }) =>
  ({
    getHandler: () => function handler() {},
    getClass: () => class TestClass {},
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  }) as any;

describe('PermissionsGuard integration', () => {
  it('allows superadmin without explicit permissions', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['roles.delete']),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const allowed = guard.canActivate(
      buildContext({
        role: 'SUPERADMIN',
        permissions: [],
      }),
    );

    expect(allowed).toBe(true);
  });

  it('blocks user missing required permission', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['roles.delete']),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const allowed = guard.canActivate(
      buildContext({
        role: 'ADMIN',
        permissions: ['roles.view'],
      }),
    );

    expect(allowed).toBe(false);
  });
});
