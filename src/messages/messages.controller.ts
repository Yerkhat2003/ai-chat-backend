import {
  Get,
  Body,
  Controller,
  HttpException,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateMessageDto } from './dto/create-message.dto';
import { MessagesService } from './messages.service';
import { UpdateMessageDto } from './dto/update-message.dto';

@ApiTags('Messages (JWT)')
@ApiBearerAuth('JWT')
@ApiUnauthorizedResponse({ description: 'Нет или неверный JWT' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.USER, Role.ADMIN, Role.SUPERADMIN)
@Controller('messages')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post()
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Создать сообщение в чате',
    description: 'Роли в JWT: USER или ADMIN.',
  })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateMessageDto) {
    return this.messagesService.create(user, dto);
  }

  @Patch(':id')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Edit user message',
    description:
      'Stores previous message content in MessageEdit history before updating.',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') messageId: string,
    @Body() dto: UpdateMessageDto,
  ) {
    return this.messagesService.update(user, messageId, dto);
  }

  @Get(':id/edits')
  @ApiOperation({
    summary: 'Get message edit history',
  })
  getEditHistory(@CurrentUser() user: AuthUser, @Param('id') messageId: string) {
    return this.messagesService.getEditHistory(user, messageId);
  }

  @Post('stream')
  @Throttle({ default: { limit: 25, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Stream AI response in chat',
    description:
      'Stores user message, streams AI text chunks, then stores final AI message.',
  })
  @ApiBody({ type: CreateMessageDto })
  @ApiProduces('text/plain')
  @ApiResponse({
    status: 200,
    description: 'Chunked text stream',
    content: {
      'text/plain': {
        schema: { type: 'string', example: 'Partial answer...' },
      },
    },
  })
  async stream(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateMessageDto,
    @Res({ passthrough: false }) res: Response,
  ) {
    const iterator = this.messagesService.createStream(user, dto);
    try {
      const first = await iterator.next();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Transfer-Encoding', 'chunked');
      res.flushHeaders?.();

      if (!first.done) {
        res.write(first.value);
      }

      while (true) {
        const next = await iterator.next();
        if (next.done) break;
        res.write(next.value);
      }
    } catch (err) {
      if (!res.headersSent) {
        const status =
          err instanceof HttpException ? err.getStatus() : 500;
        const message = err instanceof Error ? err.message : 'Stream error';
        res.status(status).json({ message });
        return;
      }

      const message = err instanceof Error ? err.message : 'Stream error';
      res.write(`\n[Stream error: ${message}]`);
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
}
