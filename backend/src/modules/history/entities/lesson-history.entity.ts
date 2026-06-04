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

  /**
   * Per-(user,bundle) LEARN-tab completion-attempt counter (starts at 1).
   *
   * The LEARN source rows (`user_progress_history`) are DELETED on reset, so a
   * learn-tab attempt cannot live there (a fresh row would always default back
   * to 1 and the +5 reward would never re-grant). This bundle-level row instead
   * survives every reset. Since `lesson_history_summary.lessonId` == the bundle
   * id == `learningLessonId` (verified 1:1 in prod), it keys the LEARN
   * completion-coin idempotency string `complete_learn:<user>:<learningLessonId>:a<attempt>`.
   * Bumped by ProgressLessonService.deleteUserProgress (the single learn-reset
   * path, used by both full and standalone reset). Not surfaced to the FE.
   */
  @Column({ type: 'int', default: 1 })
  learnAttempt: number;

  /**
   * Sticky unlock high-water-mark. Set true the first time a lesson reaches
   * 100% completion and NEVER cleared by a reset. The Home/learning listing
   * uses it to keep a previously-completed lesson reported as completed
   * (completionPercentage=100) even after its progress rows are wiped by a
   * reset — so resetting an earlier lesson cannot re-lock later lessons that
   * the user already unlocked (sequential-unlock is one-way). FE-impact=0: the
   * app still locks purely on completionPercentage==0, we just never report 0
   * for a lesson the user already passed.
   */
  @Column({ type: 'boolean', default: false })
  everCompleted: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
