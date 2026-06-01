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

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
