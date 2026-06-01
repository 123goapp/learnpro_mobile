import { Column, Entity, Index } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { Level } from '../../../common/enums/level.enum';

@Entity('lesson_evaluation_summaries')
@Index('idx_lesson_eval_user', ['userId'])
@Index('idx_lesson_eval_lesson', ['lessonId'])
@Index('idx_lesson_eval_user_lesson', ['userId', 'lessonId'])
export class LessonEvaluationSummary extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ name: 'lesson_id', type: 'int' })
  lessonId: number;

  @Column({ name: 'learning_score', type: 'float', nullable: true })
  learningScore?: number | null;

  @Column({ name: 'speak_score', type: 'float', nullable: true })
  speakScore?: number | null;

  @Column({ name: 'roleplay_score', type: 'float', nullable: true })
  roleplayScore?: number | null;

  @Column({ name: 'total_evaluation_score', type: 'float', nullable: true })
  totalEvaluationScore?: number | null;

  @Column({
    name: 'mapped_level',
    type: 'enum',
    enum: Level,
    enumName: 'lesson_evaluation_level_enum',
    nullable: true,
  })
  mappedLevel?: Level | null;

  @Column({ name: 'dimensions', type: 'jsonb', nullable: true })
  dimensions?: Record<string, unknown> | null;
}
