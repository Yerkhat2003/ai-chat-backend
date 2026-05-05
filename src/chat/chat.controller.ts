import { Body, Controller, Post, Res } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';

@ApiTags('Chat (AI, публично)')
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('message')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Отправить сообщение',
    description:
      'Публичный маршрут, JWT не нужен. Один запрос — один ответ в JSON (`{ "reply": "..." }`) от модели Gemini.',
  })
  @ApiBody({ type: SendMessageDto })
  @ApiResponse({
    status: 200,
    description: 'Ответ модели',
    schema: {
      type: 'object',
      properties: { reply: { type: 'string', example: 'Здравствуйте!' } },
    },
  })
  async sendMessage(@Body() dto: SendMessageDto) {
    return this.chatService.sendMessage(dto.message);
  }

  @Post('message/stream')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Потоковый ответ',
    description:
      'Публичный маршрут, JWT не нужен. Тело ответа — `text/plain` чанками (не JSON).',
  })
  @ApiBody({ type: SendMessageDto })
  @ApiProduces('text/plain')
  @ApiResponse({
    status: 200,
    description: 'Поток текста (chunked)',
    content: {
      'text/plain': {
        schema: { type: 'string', example: 'Фрагмент ответа…' },
      },
    },
  })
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
