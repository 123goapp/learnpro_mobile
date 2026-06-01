import { AppBaseEntity } from 'src/common/base/entities/app-base.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { SupportConversation } from './support-conversation.entity';
import { SupportMessageAttachment } from './support-message-attachment.entity';

export enum SupportSenderType {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

@Entity('support_messages')
@Index('idx_support_messages_conversation_created', ['conversationId', 'createdAt'])
export class SupportMessage extends AppBaseEntity {
  @Column({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  @Column({ name: 'sender_type', type: 'varchar' })
  senderType: SupportSenderType;

  @Column({ name: 'sender_id', type: 'uuid' })
  senderId: string;

  @Column({ name: 'content', type: 'text', nullable: true })
  content?: string | null;

  @Column({ name: 'seen_at', type: 'timestamptz', nullable: true })
  seenAt?: Date | null;

  @Column({ name: 'is_seen_by_user', type: 'boolean', default: false })
  isSeenByUser: boolean;

  @ManyToOne(() => SupportConversation, (conversation) => conversation.messages)
  @JoinColumn({ name: 'conversation_id' })
  conversation: SupportConversation;

  @OneToMany(() => SupportMessageAttachment, (attachment) => attachment.message)
  attachments?: SupportMessageAttachment[];
}
