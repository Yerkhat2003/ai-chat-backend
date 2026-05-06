import { Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { ChatsService } from './chats.service';

@ApiTags('Shared chats (public)')
@Controller('shared/chats')
export class SharedChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Get(':token')
  @ApiOperation({
    summary: 'Get shared chat by token',
    description: 'Public read-only chat view for share links.',
  })
  getSharedChat(@Param('token') token: string) {
    return this.chatsService.findSharedByToken(token);
  }

  @Post(':token/presence')
  @ApiOperation({
    summary: 'Heartbeat for shared chat presence',
    description: 'Registers that someone currently views the shared chat.',
  })
  heartbeat(
    @Param('token') token: string,
    @Req() req: Request,
  ) {
    const forwardedFor = req.headers['x-forwarded-for'];
    const ip = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor?.split(',')[0]?.trim() || req.ip || 'unknown';
    const userAgent = req.headers['user-agent'] ?? 'ua';
    const viewerKey = `${ip}:${userAgent}`;
    return this.chatsService.registerSharedPresence(token, viewerKey);
  }

  @Get(':token/presence')
  @ApiOperation({
    summary: 'Get viewer count for shared chat',
  })
  getPresence(@Param('token') token: string) {
    return this.chatsService.getSharedPresence(token);
  }
}
