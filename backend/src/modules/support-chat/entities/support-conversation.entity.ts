import { AppBaseEntity } from 'src/common/base/entities/app-base.entity';
import { Column, Entity, Index, OneToMany } from 'typeorm';
import { SupportMessage } from './support-message.entity';

@Entity('support_conversations')
@Index('uq_support_conversations_user_id', ['userId'], { unique: true })
@Index('idx_support_conversations_last_message_at', ['lastMessageAt'])
export class SupportConversation extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'admin_id', type: 'uuid', nullable: true })
  adminId?: string | null;

  @Column({ name: 'last_message_id', type: 'uuid', nullable: true })
  lastMessageId?: string | null;

  @Column({ name: 'last_message_at', type: 'timestamptz', nullable: true })
  lastMessageAt?: Date | null;

  @Column({ name: 'last_message_preview', type: 'text', nullable: true })
  lastMessagePreview?: string | null;

  @Column({ name: 'user_unread_count', type: 'int', default: 0 })
  userUnreadCount: number;

  @Column({ name: 'admin_unread_count', type: 'int', default: 0 })
  adminUnreadCount: number;

  @Column({ name: 'user_last_seen_at', type: 'timestamptz', nullable: true })
  userLastSeenAt?: Date | null;

  @Column({ name: 'admin_last_seen_at', type: 'timestamptz', nullable: true })
  adminLastSeenAt?: Date | null;

  // Admin chủ động đóng hội thoại (vd user chỉ "Cảm ơn anh" sau khi được trả lời).
  // Status derive ra 'closed' khi adminClosedAt >= lastMessageAt; user gửi message
  // mới sau adminClosedAt → tự re-open (lastMessageAt > adminClosedAt → fallback
  // về new/reopened). KHÔNG cần xoá flag — so sánh theo thời gian.
  @Column({ name: 'admin_closed_at', type: 'timestamptz', nullable: true })
  adminClosedAt?: Date | null;

  @OneToMany(() => SupportMessage, (message) => message.conversation)
  messages?: SupportMessage[];
}
