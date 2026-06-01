import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { Level } from 'src/common/enums/level.enum';

@Entity('rank_history')
@Index('idx_rank_history_user', ['userId'])
@Index('idx_rank_history_created', ['createdAt'])
@Index('idx_rank_history_level_created', ['cefrLevel', 'createdAt'])
export class RankHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ name: 'rank_position', type: 'int' })
  rankPosition: number;

  @Column({ name: 'total_users', type: 'int' })
  totalUsers: number;

  @Column({
    name: 'cefr_level',
    type: 'enum',
    enum: Level,
    enumName: 'rank_history_cefr_level_enum',
  })
  cefrLevel: Level;

  @Column({ name: 'score', type: 'float', nullable: true })
  score?: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
