import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  JoinColumn,
  ManyToOne,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { UserProgressHistory } from './history-progress-learning.entity';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';

export enum UserType {
  USER = 'user',
  AI = 'ai',
}
@Entity('user_progress_learning_lesson_history')
@Index('idx_message_progress_step', ['userProgressHistoryId'])
@Index('idx_message_step', ['step'])
@Index('idx_progressId_step_userType', ['userProgressHistoryId', 'step', 'userType'])
export class UserProgressLearningLessonHistory {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => UserProgressHistory, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userProgressHistoryId' })
  userProgressHistory: UserProgressHistory;

  @Column()
  userProgressHistoryId: number;

  @Column({ type: 'int', nullable: true })
  blockType?: number;

  @Column({ type: 'int', nullable: true })
  step?: number;

  // Nội dung: có thể là nội dung step, câu trả lời user, hoặc feedback AI
  @Column({ type: 'text', nullable: true })
  text?: string;

  @Column({ type: 'varchar', nullable: true })
  detectedLanguage?: string;

  // true = user gửi, false = hệ thống/AI gửi
  @Column({ type: 'enum', enum: UserType, nullable: true })
  userType?: UserType;

  // Chỉ có khi userType = true (user trả lời)
  @Column({ type: 'boolean', nullable: true })
  isCorrect?: boolean;

  // Feedback của AI (khi user trả lời)
  @Column({ type: 'text', nullable: true })
  aiFeedback?: string;

  @Column({ type: 'int', nullable: true })
  promptToken: number;

  @Column({ type: 'int', nullable: true })
  outputToken: number;

  @Column({ type: 'int', nullable: true })
  attemptNumber?: number;

  @Column({ type: 'boolean', nullable: true })
  isLocked?: boolean;

  @Column({ nullable: true })
  word: string;

  @Column({ type: 'varchar', nullable: true })
  voiceUrl: string;

  @Column({ type: 'uuid', nullable: true })
  evaluationHistoryId?: string | null;

  @ManyToOne(() => EvaluationHistory, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'evaluationHistoryId' })
  evaluationHistory?: EvaluationHistory | null;

  // Metadata linh hoạt
  @Column({ type: 'jsonb', nullable: true })
  metadata?: {
    stepTitle?: string;
    stepType?: string;
    audioLink?: string;
    suggestions?: string[];
    contextualFeedback?: string;

    stepId?: number;
    word?: string;
  };

  @Column({ nullable: true })
  voiceType?: string;

  @Column({ type: 'text', nullable: true })
  translateQuestion?: string;

  @Column({ type: 'text', nullable: true })
  hint?: string;

  @Column({ default: false })
  isReport?: boolean;

  @Column({ type: 'int', nullable: true, default: 0 })
  sequence: number;

  @Column({ nullable: true })
  speed?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
