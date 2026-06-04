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

  /**
   * Per-(user,roleplay) completion-attempt counter (starts at 1). Bumped by a
   * roleplay reset (full lesson reset OR standalone roleplay reset — both go
   * through ChatRoleplayLivekitService.resetProgress, which UPDATEs this row
   * rather than deleting it, so the counter survives). Drives the ROLEPLAY
   * completion-coin idempotency key
   * `complete_roleplay:<user>:<roleplayId>:a<attempt>` so the +10/+30 reward
   * re-grants exactly-once after a reset. Not surfaced to the FE.
   */
  @Column({ type: 'int', default: 1 })
  attempt: number;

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
