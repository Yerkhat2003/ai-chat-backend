import { IsString, MinLength } from 'class-validator';

export class AssignUserRoleDto {
  @IsString()
  @MinLength(1)
  roleId: string;
}
