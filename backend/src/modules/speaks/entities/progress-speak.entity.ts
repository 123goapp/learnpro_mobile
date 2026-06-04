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
import { User } from '@modules/user/entities/user.entity';

@Entity('progress_speak')
@Index('idx_progress_speak_user_lesson', ['userId', 'lessonId'], { unique: true })
@Index('idx_progress_speak_user', ['userId'])
@Index('idx_progress_speak_lesson', ['lessonId'])
@Index('idx_progress_speak_completion_status', ['completionStatus'])
@Index('idx_progress_speak_updated_at', ['updatedAt'])
export class ProgressSpeak {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'varchar', nullable: true })
  userId: string;

  @Column({ type: 'int' })
  lessonId: number;

  @Column({ type: 'int', nullable: true })
  currentWordId?: number;

  @Column({ type: 'int', array: true, nullable: true, default: [] })
  learnedWordIds?: number[];

  @Column({ type: 'int', nullable: true })
  latestVoiceWordId?: number;

  @Column({ type: 'text', nullable: true })
  voiceFileUrl?: string;

  @Column({ type: 'text', nullable: true })
  voiceFilePath?: string;

  @Column({ type: 'boolean', nullable: true })
  completionStatus?: boolean;

  @Column({ type: 'int', default: 0 })
  completionPercentage?: number;

  /**
   * Per-(user,speak) completion-attempt counter (starts at 1). Bumped by a speak
   * reset (full lesson reset OR standalone speak reset — both go through
   * HistoriesSpeakService.reset, which UPDATEs this row rather than deleting it,
   * so the counter survives). Drives the SPEAK completion-coin idempotency key
   * `complete_speak:<user>:<speakId>:a<attempt>` so the +5 reward re-grants
   * exactly-once after a reset. Not surfaced to the FE.
   */
  @Column({ type: 'int', default: 1 })
  attempt: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
