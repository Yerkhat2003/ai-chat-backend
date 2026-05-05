import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class SendMessageDto {
  @ApiProperty({
    description: 'Текст сообщения пользователя',
    example: 'Привет, как дела?',
  })
  @IsString()
  @IsNotEmpty()
  message: string;
}
