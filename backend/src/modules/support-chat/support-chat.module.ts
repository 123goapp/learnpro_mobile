import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminSupportChatController } from './controllers/admin-support-chat.controller';
import { SupportChatController } from './controllers/support-chat.controller';
import { SupportConversation } from './entities/support-conversation.entity';
import { SupportMessageAttachment } from './entities/support-message-attachment.entity';
import { SupportMessage } from './entities/support-message.entity';
import { AdminSupportChatService } from './services/admin-support-chat.service';
import { SupportChatService } from './services/support-chat.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([SupportConversation, SupportMessage, SupportMessageAttachment]),
  ],
  controllers: [SupportChatController, AdminSupportChatController],
  providers: [SupportChatService, AdminSupportChatService],
  exports: [SupportChatService],
})
export class SupportChatModule {}
