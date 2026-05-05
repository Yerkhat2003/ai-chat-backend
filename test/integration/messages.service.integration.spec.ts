import { MessageRole, Role } from '@prisma/client';
import { MessagesService } from '../../src/messages/messages.service';

describe('MessagesService integration', () => {
  it('stores previous message version and writes audit event on edit', async () => {
    const message = {
      id: 'msg-1',
      role: MessageRole.USER,
      content: 'before edit',
      chatId: 'chat-1',
      chat: { id: 'chat-1', userId: 'user-1' },
    };

    const prisma = {
      message: {
        findUnique: jest.fn().mockResolvedValue(message),
      },
      $transaction: jest.fn(async (cb: any) =>
        cb({
          messageEdit: {
            create: jest.fn().mockResolvedValue({}),
          },
          message: {
            update: jest.fn().mockResolvedValue({
              ...message,
              content: 'after edit',
              isEdited: true,
            }),
          },
        }),
      ),
    };
    const auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const service = new MessagesService(prisma as any, auditService as any);

    const result = await service.update(
      {
        userId: 'user-1',
        email: 'user@aichat.local',
        role: Role.USER,
      },
      'msg-1',
      { content: 'after edit' },
    );

    expect(prisma.message.findUnique).toHaveBeenCalledWith({
      where: { id: 'msg-1' },
      include: { chat: true },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'message.edit',
        resourceId: 'msg-1',
      }),
    );
    expect(result.content).toBe('after edit');
    expect(result.isEdited).toBe(true);
  });
});
