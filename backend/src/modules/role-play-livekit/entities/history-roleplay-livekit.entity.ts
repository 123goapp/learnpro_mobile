import { User } from '@modules/user/entities/user.entity';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Roleplay } from './roleplay.entity';
import { ProgressRoleplayLivekit } from './progress-roleplay-livekit.entity';

@Entity()
@Index('idx_history_roleplay_user_roleplay', ['userId', 'roleplayId'])
@Index('idx_history_roleplay_user_created', ['userId', 'createdAt'])
export class HistoryRoleplayLivekit {
  @PrimaryGeneratedColumn()
  id: number;

  //Relation
  @ManyToOne(() => User, (user) => user.historiesRoleplay, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'varchar', nullable: true })
  userId: string;

  @Column({ type: 'int', array: true, nullable: true, default: [] })
  tasks: number[];

  @ManyToOne(() => Roleplay, (roleplay) => roleplay.historiesRoleplay, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'lessonId' })
  roleplay: Roleplay;

  @OneToMany(() => ProgressRoleplayLivekit, (progress) => progress.historyRoleplay, {
    cascade: true,
  })
  progressRoleplay: ProgressRoleplayLivekit[];

  //
  @Column({ nullable: true })
  roleplayId: number;

  @Column({ type: 'boolean', nullable: true })
  completionStatus?: boolean;

  @Column({ type: 'int', default: 0 })
  completionPercentage?: number;

  // End-of-session feedback persisted by the RolePlay agent (end_roleplay):
  // { comm_score, grammar_score, vocab_score, highlights[], errors[],
  //   suggestions[], completed_tasks, total_tasks }. Nullable — legacy rows
  // have none, and getRoleplayResult falls back to an OpenAI-generated comment.
  @Column({ type: 'jsonb', nullable: true })
  summaryFeedback?: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
