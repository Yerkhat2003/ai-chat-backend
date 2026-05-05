import { ApiProperty } from '@nestjs/swagger';

export class SendMessageDto {
  @ApiProperty({
    description: 'Текст сообщения пользователя',
    example: 'Привет!',
  })
  message: string;
}
