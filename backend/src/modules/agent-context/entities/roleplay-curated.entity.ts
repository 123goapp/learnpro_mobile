import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';

@Entity('roleplay_curated')
@Index('idx_roleplay_curated_roleplay', ['roleplayId'])
export class RoleplayCurated {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', unique: true })
  roleplayId: number;

  @OneToOne(() => Roleplay, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roleplayId' })
  roleplay?: Roleplay;

  @Column({ type: 'jsonb', nullable: true })
  taskHints?: Record<string, string[]>;

  @Column({ type: 'jsonb', nullable: true })
  openingVariants?: string[];

  @Column({ type: 'jsonb', nullable: true })
  successCriteria?: Record<string, { keywords: string[]; intents: string[] }>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
