import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
}
