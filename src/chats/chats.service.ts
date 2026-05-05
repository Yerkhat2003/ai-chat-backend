import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { CreateChatDto } from './dto/create-chat.dto';
import { QueryChatsDto } from './dto/query-chats.dto';
import { UpdateChatDto } from './dto/update-chat.dto';

@Injectable()
export class ChatsService {
  constructor(private readonly prisma: PrismaService) {}

  private isElevatedRole(role: Role): boolean {
    return role === Role.ADMIN || role === Role.SUPERADMIN;
  }

  create(user: AuthUser, dto: CreateChatDto) {
    return this.prisma.chat.create({
      data: {
        title: dto.title.trim(),
        userId: user.userId,
      },
    });
  }

  async findAll(user: AuthUser, query: QueryChatsDto) {
    const { page, limit, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ChatWhereInput = {
      ...(search
        ? {
            title: {
              contains: search,
              mode: 'insensitive',
            },
          }
        : {}),
      ...(this.isElevatedRole(user.role as Role) ? {} : { userId: user.userId }),
    };

    const [items, total] = await Promise.all([
      this.prisma.chat.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.chat.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(user: AuthUser, id: string) {
    const chat = await this.prisma.chat.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!chat) {
      throw new NotFoundException('Chat not found');
    }

    if (!this.isElevatedRole(user.role as Role) && chat.userId !== user.userId) {
      throw new ForbiddenException('Access denied');
    }

    return chat;
  }

  async remove(user: AuthUser, id: string) {
    const chat = await this.prisma.chat.findUnique({ where: { id } });

    if (!chat) {
      throw new NotFoundException('Chat not found');
    }

    if (!this.isElevatedRole(user.role as Role) && chat.userId !== user.userId) {
      throw new ForbiddenException('Access denied');
    }

    await this.prisma.chat.delete({ where: { id } });
    return { success: true };
  }

  async update(user: AuthUser, id: string, dto: UpdateChatDto) {
    const chat = await this.prisma.chat.findUnique({ where: { id } });

    if (!chat) {
      throw new NotFoundException('Chat not found');
    }

    if (!this.isElevatedRole(user.role as Role) && chat.userId !== user.userId) {
      throw new ForbiddenException('Access denied');
    }

    const title = dto.title.trim();
    return this.prisma.chat.update({
      where: { id },
      data: { title },
    });
  }

  async createShareLink(user: AuthUser, id: string) {
    const chat = await this.prisma.chat.findUnique({ where: { id } });

    if (!chat) {
      throw new NotFoundException('Chat not found');
    }

    if (!this.isElevatedRole(user.role as Role) && chat.userId !== user.userId) {
      throw new ForbiddenException('Access denied');
    }

    const existing = await this.prisma.chatShare.findUnique({
      where: { chatId: id },
      select: { token: true },
    });
    if (existing) {
      return {
        token: existing.token,
        shareUrlPath: `/shared/chat/${existing.token}`,
      };
    }

    const token = randomBytes(24).toString('hex');
    const created = await this.prisma.chatShare.create({
      data: {
        chatId: id,
        token,
        createdById: user.userId,
      },
      select: {
        token: true,
      },
    });

    return {
      token: created.token,
      shareUrlPath: `/shared/chat/${created.token}`,
    };
  }

  async findSharedByToken(token: string) {
    const shared = await this.prisma.chatShare.findUnique({
      where: { token },
      include: {
        chat: {
          include: {
            messages: {
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!shared) {
      throw new NotFoundException('Shared chat not found');
    }

    return {
      id: shared.chat.id,
      title: shared.chat.title,
      createdAt: shared.chat.createdAt,
      messages: shared.chat.messages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        isEdited: message.isEdited,
        editedAt: message.editedAt,
      })),
    };
  }
}
