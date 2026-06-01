import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ProgressFreetalk } from './progress-freetalk.entity';
import { User } from '@modules/user/entities/user.entity';
import { FreetalkHistoryType } from '../const/freetalk.const';

@Entity('freetalk_histories')
@Index('idx_freetalk_history_user', ['userId'])
@Index('idx_freetalk_history_updated', ['updatedAt'])
@Index('idx_freetalk_history_last_message', ['lastMessageAt'])
@Index('idx_freetalk_history_created', ['createdAt'])
@Index('idx_freetalk_history_user_updated', ['userId', 'updatedAt'])
@Index('idx_freetalk_history_user_type_updated', ['userId', 'type', 'updatedAt'])
export class FreetalkHistory {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, (user) => user.freetalkHistories, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ type: 'text', nullable: true })
  name?: string | null;

  @Column({ type: 'varchar', nullable: true })
  icon?: string | null;

  @Column({ type: 'varchar', nullable: true })
  timezone?: string | null;

  @Column({ type: 'enum', enum: FreetalkHistoryType, default: FreetalkHistoryType.FREETALK })
  type: FreetalkHistoryType;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt?: Date | null;

  @Column({ name: 'last_message_at', type: 'timestamptz', nullable: true })
  lastMessageAt?: Date | null;

  @Column({ name: 'exited_at', type: 'timestamptz', nullable: true })
  exitedAt?: Date | null;

  @OneToMany(() => ProgressFreetalk, (progress) => progress.history, { cascade: true })
  progress?: ProgressFreetalk[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt?: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}
