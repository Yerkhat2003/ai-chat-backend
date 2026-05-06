import { IsOptional, IsString } from 'class-validator';

export class PinChatMessageDto {
  @IsOptional()
  @IsString()
  messageId?: string | null;
}
