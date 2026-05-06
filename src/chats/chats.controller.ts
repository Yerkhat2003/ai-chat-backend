import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { RolesGuard } from '../common/guards/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ChatsService } from './chats.service';
import { CreateChatDto } from './dto/create-chat.dto';
import { QueryChatsDto } from './dto/query-chats.dto';
import { UpdateChatDto } from './dto/update-chat.dto';
import { PinChatMessageDto } from './dto/pin-chat-message.dto';

@ApiTags('Chats (JWT)')
@ApiBearerAuth('JWT')
@ApiUnauthorizedResponse({ description: 'Нет или неверный JWT' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.USER, Role.ADMIN, Role.SUPERADMIN)
@Controller('chats')
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Post()
  @ApiOperation({
    summary: 'Создать чат',
    description: 'Роли в JWT: USER или ADMIN.',
  })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateChatDto) {
    return this.chatsService.create(user, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Список чатов',
    description: 'Роли: USER или ADMIN.',
  })
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryChatsDto) {
    return this.chatsService.findAll(user, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Чат по id',
    description: 'Роли: USER или ADMIN.',
  })
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chatsService.findOne(user, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Переименовать чат',
    description: 'Роли: USER или ADMIN. Переименовывать может владелец или администратор.',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateChatDto,
  ) {
    return this.chatsService.update(user, id, dto);
  }

  @Post(':id/share')
  @ApiOperation({
    summary: 'Create or get share link',
    description: 'Returns a public read-only link token for the chat.',
  })
  createShareLink(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chatsService.createShareLink(user, id);
  }

  @Patch(':id/pin')
  @ApiOperation({
    summary: 'Pin message in chat',
    description: 'Pins one message as chat highlight. Pass null/empty messageId to clear.',
  })
  pinMessage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PinChatMessageDto,
  ) {
    return this.chatsService.pinMessage(user, id, dto.messageId ?? null);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Удалить чат',
    description: 'Роли: USER или ADMIN.',
  })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chatsService.remove(user, id);
  }
}
