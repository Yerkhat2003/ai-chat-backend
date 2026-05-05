import { Transform } from 'class-transformer';
import { IsOptional, IsString, Min } from 'class-validator';

export class QueryChatsDto {
  @IsOptional()
  @Transform(({ value }) => Number(value ?? 1))
  @Min(1)
  page = 1;

  @IsOptional()
  @Transform(({ value }) => Number(value ?? 10))
  @Min(1)
  limit = 10;

  @IsOptional()
  @IsString()
  search?: string;
}
