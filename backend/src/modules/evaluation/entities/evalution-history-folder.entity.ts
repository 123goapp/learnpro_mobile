import { AppBaseEntity } from 'src/common/base/entities/app-base.entity';
import { Column, Entity } from 'typeorm';

@Entity('evaluation_history_folders')
export class EvaluationHistoryFolder extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ name: 'folder_id', type: 'varchar', nullable: true })
  folderId?: string | null;

  @Column({ name: 'word_id', type: 'int', nullable: true })
  wordId?: number | null;

  @Column({ name: 'reference_text', type: 'text', nullable: true })
  referenceText?: string | null;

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

  @Column({ name: 'evaluation_result', type: 'jsonb', nullable: true })
  evaluationResult?: Record<string, unknown> | null;

  @Column({ name: 'raw_assessment_response', type: 'jsonb', nullable: true })
  rawAssessmentResponse?: Record<string, unknown> | null;
}
