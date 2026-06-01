import { Column, Entity, Index } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { Level } from '../../../common/enums/level.enum';
import {
  EvaluationModeEnum,
  EvaluationTypeEnum,
  LearningStepTypeEnum,
} from '../const/evaluation.const';

@Entity('evaluation_histories')
@Index('idx_evaluation_histories_user', ['userId'])
@Index('idx_evaluation_histories_lesson', ['lessonId'])
@Index('idx_evaluation_histories_type', ['evaluationType'])
@Index('idx_evaluation_histories_user_lesson_type', ['userId', 'lessonId', 'evaluationType'])
@Index('idx_evaluation_histories_user_lesson_created', ['userId', 'lessonId', 'createdAt'])
@Index('idx_evaluation_histories_step_type', ['stepType'])
export class EvaluationHistory extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ name: 'lesson_id', type: 'int', nullable: true })
  lessonId?: number | null;

  @Column({ name: 'word_id', type: 'int', nullable: true })
  wordId?: number | null;

  @Column({
    name: 'step_type',
    type: 'enum',
    enum: LearningStepTypeEnum,
    enumName: 'evaluation_step_type_enum',
    nullable: true,
  })
  stepType?: LearningStepTypeEnum | null;

  @Column({
    name: 'evaluation_type',
    type: 'enum',
    enum: EvaluationTypeEnum,
    enumName: 'evaluation_type_enum',
  })
  evaluationType: EvaluationTypeEnum;

  @Column({
    name: 'mode',
    type: 'enum',
    enum: EvaluationModeEnum,
    enumName: 'evaluation_mode_enum',
    nullable: true,
  })
  mode?: EvaluationModeEnum | null;

  @Column({ name: 'reference_text', type: 'text', nullable: true })
  referenceText?: string | null;

  @Column({ name: 'recognized_text', type: 'text', nullable: true })
  recognizedText?: string | null;

  @Column({ name: 'audio_file_name', type: 'varchar', nullable: true })
  audioFileName?: string | null;

  @Column({ name: 'pronunciation_score', type: 'float', nullable: true })
  pronunciationScore?: number | null;

  @Column({ name: 'accuracy_score', type: 'float', nullable: true })
  accuracyScore?: number | null;

  @Column({ name: 'fluency_score', type: 'float', nullable: true })
  fluencyScore?: number | null;

  @Column({ name: 'completeness_score', type: 'float', nullable: true })
  completenessScore?: number | null;

  @Column({ name: 'prosody_score', type: 'float', nullable: true })
  prosodyScore?: number | null;

  @Column({ name: 'final_score', type: 'float', nullable: true })
  finalScore?: number | null;

  @Column({
    name: 'mapped_level',
    type: 'enum',
    enum: Level,
    enumName: 'evaluation_level_enum',
    nullable: true,
  })
  mappedLevel?: Level | null;

  @Column({ name: 'evaluation_result', type: 'jsonb', nullable: true })
  evaluationResult?: Record<string, unknown> | null;

  @Column({ name: 'raw_assessment_response', type: 'jsonb', nullable: true })
  rawAssessmentResponse?: Record<string, unknown> | null;
}
