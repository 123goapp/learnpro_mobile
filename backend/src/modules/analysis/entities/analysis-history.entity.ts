import { Column, Entity, Index } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { AnalysisType } from '../../../common/enums/analysis-type.enum';

@Entity('analysis_history')
@Index('idx_analysis_history_user', ['userId'])
@Index('idx_analysis_history_user_type', ['userId', 'analysisType'])
@Index(
  'idx_analysis_history_unique',
  ['userId', 'analysisType', 'originalText', 'nativeLanguage'],
  {
    unique: true,
  },
)
export class AnalysisHistory extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({
    name: 'analysis_type',
    type: 'enum',
    enum: AnalysisType,
    enumName: 'analysis_type_enum',
  })
  analysisType: AnalysisType;

  @Column({ name: 'original_text', type: 'text' })
  originalText: string;

  @Column({ name: 'native_language', type: 'varchar', length: 50 })
  nativeLanguage: string;

  @Column({ type: 'jsonb' })
  result: Record<string, unknown>;

  @Column({ name: 'folder_id', type: 'uuid', nullable: true })
  folderId?: string | null;
}
