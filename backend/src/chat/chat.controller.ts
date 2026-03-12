import { Body, Controller, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';

@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('message')
  async sendMessage(@Body() dto: SendMessageDto) {
    const reply = await this.chatService.sendMessage(dto.message);
    return reply;
  }

  @Post('message/stream')
  async streamMessage(
    @Body() dto: SendMessageDto,
    @Res({ passthrough: false }) res: Response,
  ) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Transfer-Encoding', 'chunked');
    res.flushHeaders?.();

    try {
      for await (const chunk of this.chatService.streamMessage(dto.message)) {
        res.write(chunk);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Stream error';
      res.write(`[Ошибка: ${msg}]`);
    } finally {
      res.end();
    }
  }
}
