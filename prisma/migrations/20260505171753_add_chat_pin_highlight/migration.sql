-- AlterTable
ALTER TABLE "Chat" ADD COLUMN     "pinnedMessageId" TEXT;

-- CreateIndex
CREATE INDEX "Chat_pinnedMessageId_idx" ON "Chat"("pinnedMessageId");
