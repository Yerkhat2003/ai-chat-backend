import {
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class UpdateRbacRoleDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @Matches(/^[A-Z0-9_]+$/, {
    message:
      'Role name must be uppercase and can include A-Z, 0-9, and underscore',
  })
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissionKeys?: string[];
}
