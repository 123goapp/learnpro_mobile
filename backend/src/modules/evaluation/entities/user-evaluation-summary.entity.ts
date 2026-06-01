import { Column, Entity, Index } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { Level } from '../../../common/enums/level.enum';

@Entity('user_evaluation_summaries')
@Index('idx_user_eval_user', ['userId'])
export class UserEvaluationSummary extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'varchar', unique: true })
  userId: string;

  @Column({ name: 'total_score', type: 'float', nullable: true })
  totalScore?: number | null;

  @Column({
    name: 'mapped_level',
    type: 'enum',
    enum: Level,
    enumName: 'user_evaluation_level_enum',
    nullable: true,
  })
  mappedLevel?: Level | null;

  @Column({ name: 'dimensions', type: 'jsonb', nullable: true })
  dimensions?: Record<string, unknown> | null;

  @Column({ name: 'latest_sources', type: 'jsonb', nullable: true })
  latestSources?: Record<string, unknown> | null;
}
