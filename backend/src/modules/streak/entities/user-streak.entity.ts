import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '@modules/user/entities/user.entity';

@Entity('users_streak')
@Index('idx_users_streak_user', ['userId'])
@Index('idx_users_streak_last_session', ['lastSessionDate'])
export class UserStreak {
  @PrimaryColumn({ name: 'user_id', type: 'varchar' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ name: 'streak_days', type: 'int', default: 0 })
  streakDays: number;

  @Column({ name: 'longest_streak', type: 'int', default: 0 })
  longestStreak: number;

  @Column({ name: 'last_session_date', type: 'varchar', nullable: true })
  lastSessionDate?: string | null; // YYYY-MM-DD (local date key)

  @Column({ name: 'streak_freeze_remaining', type: 'int', default: 0 })
  streakFreezeRemaining: number;

  @Column({ name: 'coin_balance', type: 'numeric', precision: 12, scale: 2, default: 0 })
  coinBalance: number;

  @Column({ name: 'record_dates', type: 'text', array: true, default: () => 'ARRAY[]::text[]' })
  recordDates: string[];
}
