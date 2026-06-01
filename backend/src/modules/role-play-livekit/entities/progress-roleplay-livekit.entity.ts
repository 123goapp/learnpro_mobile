import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { HistoryRoleplayLivekit } from './history-roleplay-livekit.entity';

export enum UserType {
  USER = 'user',
  AI = 'ai',
}
@Entity()
@Index('idx_progress_history_roleplay_id', ['historyRoleplayId'])
@Index('idx_progress_history_roleplay_id_sequence_created_at', [
  'historyRoleplayId',
  'sequence',
  'createdAt',
])
@Index('idx_progress_history_roleplay_id_is_improve', ['historyRoleplayId', 'isImprove'])
@Index('idx_progress_history_created_at', ['historyRoleplayId', 'createdAt', 'id'])
export class ProgressRoleplayLivekit {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => HistoryRoleplayLivekit, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'historyRoleplayId' })
  historyRoleplay: HistoryRoleplayLivekit;

  @Column()
  historyRoleplayId: number;

  @Column({ type: 'int', nullable: true })
  task: number;

  @Column({ type: 'boolean', nullable: true })
  isCorrect: boolean;

  @Column({ type: 'boolean', nullable: true })
  isImprove: boolean;

  @Column({ type: 'text', nullable: true })
  improved_sentence: string;

  @Column({ type: 'text', nullable: true })
  explanation: string;

  @Column({ type: 'enum', enum: UserType, nullable: true })
  userType?: UserType;

  // Nội dung: có thể là nội dung step, câu trả lời user, hoặc feedback AI
  @Column({ type: 'text', nullable: true })
  text?: string;

  @Column({ type: 'int', nullable: true, default: 0 })
  sequence: number;

  @Column({ type: 'uuid', nullable: true })
  evaluationHistoryId?: string | null;

  @ManyToOne(() => EvaluationHistory, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'evaluationHistoryId' })
  evaluationHistory?: EvaluationHistory | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
