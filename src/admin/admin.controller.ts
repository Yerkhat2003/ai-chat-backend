import {
  Body,
  Controller,
  Delete,
  Get,
  MessageEvent,
  Param,
  Patch,
  Post,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { interval, from, map, startWith, switchMap } from 'rxjs';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { AdminService } from './admin.service';
import { AssignUserRoleDto } from './dto/assign-user-role.dto';
import { CreateRbacRoleDto } from './dto/create-rbac-role.dto';
import { UpdateRbacRoleDto } from './dto/update-rbac-role.dto';

@ApiTags('Admin (JWT)')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('stats')
  @RequirePermissions('admin.stats.view')
  @ApiOperation({
    summary: 'Get admin analytics',
    description: 'Returns aggregate stats for admin dashboard.',
  })
  getStats() {
    return this.adminService.getStats();
  }

  @Sse('stats/stream')
  @RequirePermissions('admin.stats.view')
  @ApiOperation({
    summary: 'Stream admin analytics',
  })
  streamStats() {
    return interval(5000).pipe(
      startWith(0),
      switchMap(() => from(this.adminService.getStats())),
      map(
        (payload): MessageEvent => ({
          type: 'stats',
          data: payload,
        }),
      ),
    );
  }

  @Get('permissions')
  @RequirePermissions('roles.view')
  @ApiOperation({
    summary: 'List permissions',
  })
  getPermissions() {
    return this.adminService.getPermissions();
  }

  @Get('roles')
  @RequirePermissions('roles.view')
  @ApiOperation({
    summary: 'List RBAC roles',
  })
  getRoles() {
    return this.adminService.getRoles();
  }

  @Post('roles')
  @RequirePermissions('roles.create')
  @ApiOperation({
    summary: 'Create RBAC role',
  })
  createRole(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRbacRoleDto,
  ) {
    return this.adminService.createRole(user, dto);
  }

  @Patch('roles/:id')
  @RequirePermissions('roles.update')
  @ApiOperation({
    summary: 'Update RBAC role',
  })
  updateRole(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateRbacRoleDto,
  ) {
    return this.adminService.updateRole(user, id, dto);
  }

  @Delete('roles/:id')
  @RequirePermissions('roles.delete')
  @ApiOperation({
    summary: 'Delete RBAC role',
  })
  deleteRole(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.adminService.deleteRole(user, id);
  }

  @Get('users')
  @RequirePermissions('users.view')
  @ApiOperation({
    summary: 'List users with assigned roles',
  })
  getUsers(@Query('search') search?: string) {
    return this.adminService.listUsers(search);
  }

  @Get('audit-logs')
  @RequirePermissions('audit.view')
  @ApiOperation({
    summary: 'List audit logs',
  })
  getAuditLogs(@Query('limit') limit?: string) {
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.adminService.listAuditLogs(parsedLimit);
  }

  @Post('users/:id/roles')
  @RequirePermissions('users.roles.assign')
  @ApiOperation({
    summary: 'Assign role to user',
  })
  assignRole(
    @CurrentUser() actor: AuthUser,
    @Param('id') userId: string,
    @Body() dto: AssignUserRoleDto,
  ) {
    return this.adminService.assignRoleToUser(actor, userId, dto);
  }

  @Delete('users/:id/roles/:roleId')
  @RequirePermissions('users.roles.remove')
  @ApiOperation({
    summary: 'Remove role from user',
  })
  removeRole(
    @CurrentUser() actor: AuthUser,
    @Param('id') userId: string,
    @Param('roleId') roleId: string,
  ) {
    return this.adminService.removeRoleFromUser(actor, userId, roleId);
  }
}
