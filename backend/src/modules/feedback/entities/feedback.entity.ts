import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { FeedbackType } from '../../../common/enums/feedback-type.enum';
import { User } from '../../user/entities/user.entity';

@Entity('feedbacks')
@Index('idx_feedbacks_type', ['type'])
@Index('idx_feedbacks_rated', ['rated'])
@Index('idx_feedbacks_user_id', ['userId'])
export class Feedback extends AppBaseEntity {
  @Column({ type: 'int', nullable: true })
  rated?: number | null;

  @Column({ type: 'enum', enum: FeedbackType, enumName: 'feedback_type_enum', nullable: true })
  type?: FeedbackType | null;

  @Column({ type: 'text', nullable: true })
  content?: string | null;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @ManyToOne(() => User, (user) => user.feedbacks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}
