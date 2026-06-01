import { AppBaseEntity } from 'src/common/base/entities/app-base.entity';
import { LearningLivekit } from 'src/common/enums/learning-livekit.enum';
import { PaymentStatus } from 'src/common/enums/payment-status.enum';
import { Column, Entity, Index } from 'typeorm';

@Entity()
@Index('idx_time_response_livekit_user_id', ['userId'])
@Index('idx_time_response_livekit_type_created_at', ['typeLivekit', 'createdAt'])
@Index('idx_time_response_livekit_payment_created_at', ['paymentStatus', 'createdAt'])
@Index('idx_time_response_livekit_error_created_at', ['isError', 'createdAt'])
@Index('idx_time_response_livekit_user_created_at', ['userId', 'createdAt'])
export class TimeResponseLivekit extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string;

  @Column({ name: 'time_response', type: 'int' })
  timeResponse: number;

  @Column({
    name: 'type_livekit',
    type: 'enum',
    enum: LearningLivekit,
    enumName: 'learning_livekit_enum',
  })
  typeLivekit: LearningLivekit;

  @Column({
    name: 'payment_status',
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payment_status_enum',
  })
  paymentStatus: PaymentStatus;

  @Column({ name: 'is_error', type: 'boolean', nullable: true })
  isError: boolean;
}
