import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { FreetalkHistory } from './freetalk-history.entity';
import { FreetalkUserType } from '../const/freetalk.const';

@Entity('progress_freetalk')
@Index('idx_progress_freetalk_history', ['historyId'])
@Index('idx_progress_freetalk_history_sequence', ['historyId', 'sequence'])
@Index('idx_progress_freetalk_history_user_type', ['historyId', 'userType'])
@Index('idx_progress_freetalk_history_created', ['historyId', 'createdAt'])
export class ProgressFreetalk {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => FreetalkHistory, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'history_id' })
  history: FreetalkHistory;

  @Column({ name: 'history_id', type: 'int' })
  historyId: number;

  @Column({ type: 'enum', enum: FreetalkUserType, nullable: true })
  userType?: FreetalkUserType;

  @Column({ type: 'text', nullable: true })
  text?: string;

  @Column({ type: 'int', nullable: true, default: 0 })
  sequence: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
