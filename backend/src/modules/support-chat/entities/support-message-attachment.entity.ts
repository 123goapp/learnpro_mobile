import { AppBaseEntity } from 'src/common/base/entities/app-base.entity';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { SupportMessage } from './support-message.entity';

@Entity('support_message_attachments')
export class SupportMessageAttachment extends AppBaseEntity {
  @Column({ name: 'message_id', type: 'uuid' })
  messageId: string;

  @Column({ name: 'file_url', type: 'text' })
  fileUrl: string;

  @Column({ name: 'file_type', type: 'varchar' })
  fileType: string;

  @Column({ name: 'original_name', type: 'varchar', nullable: true })
  originalName?: string;

  @Column({ name: 'size', type: 'int', nullable: true })
  size?: number;

  @ManyToOne(() => SupportMessage, (message) => message.attachments)
  @JoinColumn({ name: 'message_id' })
  message: SupportMessage;
}
