import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LessonPartEnum } from '../enums/lesson-part.enum';

@Entity('lesson_history_summary')
@Index('idx_lesson_history_user_lesson', ['userId', 'lessonId'], { unique: true })
@Index('idx_lesson_history_user', ['userId'])
@Index('idx_lesson_history_lesson', ['lessonId'])
@Index('idx_lesson_history_completion_status', ['completionStatus'])
@Index('idx_lesson_history_updated_at', ['updatedAt'])
export class LessonHistorySummary {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', nullable: true })
  userId: string;

  @Column({ type: 'int' })
  lessonId: number;

  @Column({ type: 'enum', enum: LessonPartEnum, nullable: true })
  currentPart?: LessonPartEnum | null;

  @Column({ type: 'int', default: 0 })
  completionPercentage?: number;

  @Column({ type: 'boolean', nullable: true })
  completionStatus?: boolean | null;

  @Column({ type: 'int', default: 0 })
  learningCompletionPercentage?: number;

  @Column({ type: 'int', default: 0 })
  speakCompletionPercentage?: number;

  @Column({ type: 'int', default: 0 })
  roleplayCompletionPercentage?: number;

  @Column({ type: 'int', default: 0 })
  taskDone: number;

  @Column({ type: 'int', default: 0 })
  vocabDone: number;

  /**
   * Completion-attempt counter (starts at 1). Bumped by a full lesson reset so
   * the COMPLETE_ALL_TABS (+20) idempotency key
   * `complete_all_tabs:<user>:<bundle>:a<attempt>` rolls over — exactly-once per
   * attempt, re-grantable after reset. Not surfaced to the FE.
   */
  @Column({ type: 'int', default: 1 })
  attempt: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
