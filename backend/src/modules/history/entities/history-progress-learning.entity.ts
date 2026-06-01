import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  JoinColumn,
  ManyToOne,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { LearningLesson } from '../../learning/entities/lesson.entity';
import { UserProgressLearningLessonHistory } from './history-progress-learning-lesson.entity';

export enum StatusLessonResult {
  PASS = 'pass',
  FAIL = 'fail',
}

@Entity()
@Index('idx_user_progress_history_user_lesson', ['userId', 'lessonId'])
@Index('idx_user_progress_id', ['id'])
@Index('idx_user_progress_history_user', ['userId'])
@Index('idx_user_progress_history_lesson', ['lessonId'])
@Index('idx_user_progress_history_status', ['status'])
@Index('idx_user_progress_history_completion_status', ['completionStatus'])
@Index('idx_user_progress_history_created_at', ['createdAt'])
export class UserProgressHistory {
  @PrimaryGeneratedColumn()
  id?: number;

  @OneToMany(
    () => UserProgressLearningLessonHistory,
    (questionStatus) => questionStatus.userProgressHistory,
    { cascade: true },
  )
  userLearningLessonProgressHistory: UserProgressLearningLessonHistory[];

  @ManyToOne(() => User, (user) => user.progressHistories, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'varchar', nullable: true })
  userId: string;

  @ManyToOne(() => LearningLesson, (lesson) => lesson.progressHistories, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'lessonId' })
  lesson?: LearningLesson;

  @Column({ nullable: true })
  lessonId: number;

  @Column({ type: 'varchar', default: 'en' })
  nativeLanguage: string;

  @Column({ type: 'varchar', default: 'en' })
  language: string;

  @Column({ type: 'int', nullable: true })
  stepCurrent?: number;

  @Column({ type: 'boolean', default: false })
  status?: boolean;

  @Column({ type: 'boolean', nullable: true })
  completionStatus?: boolean;

  @Column({ type: 'int', nullable: true })
  completedSteps?: number;

  @Column({ type: 'int', nullable: true })
  totalSteps?: number;

  @Column({ type: 'int', default: 0 })
  completionPercentage?: number;

  @Column({ type: 'varchar', nullable: true })
  lesson_result?: StatusLessonResult;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt?: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  readonly updatedAt!: Date;
}
