import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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
}
