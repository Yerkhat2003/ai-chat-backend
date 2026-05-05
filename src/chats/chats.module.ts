import { Module } from '@nestjs/common';
import { ChatsController } from './chats.controller';
import { ChatsService } from './chats.service';
import { SharedChatsController } from './shared-chats.controller';

@Module({
  controllers: [ChatsController, SharedChatsController],
  providers: [ChatsService],
  exports: [ChatsService],
})
export class ChatsModule {}
