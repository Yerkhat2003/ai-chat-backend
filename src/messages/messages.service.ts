import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MessageRole, Role } from '@prisma/client';
import { GoogleGenAI } from '@google/genai';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';

@Injectable()
export class MessagesService {
  private readonly genai: GoogleGenAI | null;
  private readonly modelName: string;
  private readonly memoryWindow = 5;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {
    const apiKey = process.env.GEMINI_API_KEY;
    this.genai = apiKey ? new GoogleGenAI({ apiKey }) : null;
    this.modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  }

  private isElevatedRole(role: Role): boolean {
    return role === Role.ADMIN || role === Role.SUPERADMIN;
  }

  async create(user: AuthUser, dto: CreateMessageDto) {
    const { chat, content, promptContent } = await this.validateAndPrepareInput(
      user,
      dto,
    );
    const finalPrompt = await this.buildPromptWithHistory(chat.id, promptContent);

    const userMessage = await this.prisma.message.create({
      data: {
        chatId: chat.id,
        content,
        role: MessageRole.USER,
      },
    });

    const reply = await this.generateAiReply(finalPrompt);

    const aiMessage = await this.prisma.message.create({
      data: {
        chatId: chat.id,
        content: reply,
        role: MessageRole.AI,
      },
    });

    return {
      userMessage,
      reply: aiMessage.content,
      message: aiMessage,
    };
  }

  async *createStream(
    user: AuthUser,
    dto: CreateMessageDto,
  ): AsyncGenerator<string> {
    const { chat, content, promptContent } = await this.validateAndPrepareInput(
      user,
      dto,
    );
    const finalPrompt = await this.buildPromptWithHistory(chat.id, promptContent);

    await this.prisma.message.create({
      data: {
        chatId: chat.id,
        content,
        role: MessageRole.USER,
      },
    });

    let fullReply = '';
    for await (const chunk of this.generateAiReplyStream(finalPrompt)) {
      fullReply += chunk;
      yield chunk;
    }

    await this.prisma.message.create({
      data: {
        chatId: chat.id,
        content: fullReply.trim() || 'No response from the model.',
        role: MessageRole.AI,
      },
    });
  }

  async update(user: AuthUser, messageId: string, dto: UpdateMessageDto) {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: {
        chat: true,
      },
    });
    if (!message) {
      throw new NotFoundException('Message not found');
    }

    if (message.role !== MessageRole.USER) {
      throw new BadRequestException('Only USER messages can be edited');
    }

    if (
      !this.isElevatedRole(user.role as Role) &&
      message.chat.userId !== user.userId
    ) {
      throw new ForbiddenException('Access denied');
    }

    const nextContent = dto.content.trim();
    if (!nextContent) {
      throw new BadRequestException('Message content cannot be empty');
    }
    if (nextContent === message.content) {
      return message;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.messageEdit.create({
        data: {
          messageId: message.id,
          previousContent: message.content,
        },
      });
      return tx.message.update({
        where: { id: message.id },
        data: {
          content: nextContent,
          isEdited: true,
          editedAt: new Date(),
        },
      });
    });

    await this.auditService.log({
      actorId: user.userId,
      action: 'message.edit',
      resourceType: 'message',
      resourceId: message.id,
      metadata: {
        chatId: message.chatId,
      },
    });

    return updated;
  }

  async getEditHistory(user: AuthUser, messageId: string) {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: {
        chat: true,
      },
    });
    if (!message) {
      throw new NotFoundException('Message not found');
    }

    if (
      !this.isElevatedRole(user.role as Role) &&
      message.chat.userId !== user.userId
    ) {
      throw new ForbiddenException('Access denied');
    }

    return this.prisma.messageEdit.findMany({
      where: { messageId },
      orderBy: { editedAt: 'desc' },
    });
  }

  private async validateAndPrepareInput(user: AuthUser, dto: CreateMessageDto) {
    const chat = await this.prisma.chat.findUnique({
      where: { id: dto.chatId },
    });

    if (!chat) {
      throw new NotFoundException('Chat not found');
    }

    if (!this.isElevatedRole(user.role as Role) && chat.userId !== user.userId) {
      throw new ForbiddenException('Access denied');
    }

    const content = dto.content.trim();
    if (!content) {
      throw new BadRequestException('Message content cannot be empty');
    }

    const promptContent = dto.promptContent?.trim() || content;
    if (!promptContent) {
      throw new BadRequestException('Prompt content cannot be empty');
    }

    return { chat, content, promptContent };
  }

  private async buildPromptWithHistory(
    chatId: string,
    promptContent: string,
  ): Promise<string> {
    const recentMessages = await this.prisma.message.findMany({
      where: { chatId },
      orderBy: { createdAt: 'desc' },
      take: this.memoryWindow,
      select: {
        role: true,
        content: true,
      },
    });

    const orderedMessages = [...recentMessages].reverse();
    const historyBlock = orderedMessages
      .map((message) => {
        const speaker = message.role === MessageRole.USER ? 'User' : 'Assistant';
        return `${speaker}: ${this.truncateForPrompt(message.content)}`;
      })
      .join('\n');

    return [
      'You are a helpful AI assistant in an ongoing chat.',
      'Use chat history for context and keep responses concise by default.',
      'Do not use poetic or overly dramatic style unless user asks for it.',
      historyBlock ? `Recent history:\n${historyBlock}` : '',
      `Current user request:\n${promptContent}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  private truncateForPrompt(content: string): string {
    const normalized = content.replace(/\s+/g, ' ').trim();
    if (normalized.length <= 600) return normalized;
    return `${normalized.slice(0, 600)}...`;
  }

  private async generateAiReply(prompt: string): Promise<string> {
    if (!this.genai) {
      throw new Error('GEMINI_API_KEY is not configured.');
    }

    const response = await this.genai.models.generateContent({
      model: this.modelName,
      contents: prompt,
    });

    return response.text?.trim() || 'No response from the model.';
  }

  private async *generateAiReplyStream(
    prompt: string,
  ): AsyncGenerator<string> {
    if (!this.genai) {
      throw new Error('GEMINI_API_KEY is not configured.');
    }

    const stream = await this.genai.models.generateContentStream({
      model: this.modelName,
      contents: prompt,
    });

    for await (const chunk of stream) {
      if (chunk?.text) {
        yield chunk.text;
      }
    }
  }
}
