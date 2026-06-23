import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '@modules/user/entities/user.entity';

export enum CoinTransactionType {
  CREDIT = 'credit',
  DEBIT = 'debit',
}

export enum CoinTransactionSource {
  DAILY_LOGIN = 'daily_login',
  STREAK_MILESTONE_7 = 'streak_milestone_7',
  STREAK_MILESTONE_30 = 'streak_milestone_30',
  SPEND_STREAK_FREEZE = 'spend_streak_freeze',
  SPEND_BONUS_LESSON = 'spend_bonus_lesson',
  SPEND_ROLEPLAY_HINT = 'spend_roleplay_hint',
  SPEND_CHARACTER = 'spend_character',
  SPEND_HINT = 'spend_hint',
  // ✅ Thêm mới: hoàn thành bài học
  COMPLETE_LESSON_LEARN = 'complete_lesson_learn', // hoàn thành tab Learn
  COMPLETE_LESSON_SPEAK = 'complete_lesson_speak', // hoàn thành tab Speak
  COMPLETE_LESSON_ROLEPLAY = 'complete_lesson_roleplay', // RolePlay trong LearnPath Tab3 (+10)
  // 2026-06-23: tách RolePlay bottom-bar/My RolePlay (standalone, typeLearning != LEARNING) thành
  // source RIÊNG để Coin History phân biệt với RolePlay LearnPath (+10). Amount +30.
  // ⚠️ Tên RÕ RÀNG để phân biệt với complete_lesson_roleplay (LearnPath). FE PHẢI update CoinSourceType:
  // init?(source:) + .source + query reward-status bottom-bar = 'standalone_roleplay_completed'.
  STANDALONE_ROLEPLAY_COMPLETED = 'standalone_roleplay_completed', // RolePlay bottom-bar/My RolePlay (+30)
  COMPLETE_ALL_TABS = 'complete_all_tabs', // hoàn thành cả 3 tabs trong 1 lesson
  PRONUNCIATION_MILESTONE_80 = 'pronunciation_milestone_80',
  // 2026-06-22: đạt điểm TỔNG (overallScore Home) >= 90 lần đầu → +20 coin.
  SCORE_MILESTONE_90 = 'score_milestone_90',
}
@Entity('coin_transactions')
@Index('idx_coin_tx_user', ['userId'])
@Index('idx_coin_tx_created', ['createdAt'])
export class CoinTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  user?: User;

  @Column({ type: 'int' })
  amount: number; // positive for credit, negative for debit

  @Column({ type: 'enum', enum: CoinTransactionType, enumName: 'coin_tx_type_enum' })
  type: CoinTransactionType;

  @Column({ type: 'enum', enum: CoinTransactionSource, enumName: 'coin_tx_source_enum' })
  source: CoinTransactionSource;

  // ✅ Bug 3: optional idempotency key. When set (e.g. lesson-scoped completion
  // rewards) a UNIQUE partial index guarantees the grant is recorded at most
  // once, so re-hitting a result screen cannot re-apply the reward. NULL for all
  // legacy / non-idempotent transactions (spends, daily login, etc.).
  @Column({ name: 'idempotency_key', type: 'varchar', length: 255, nullable: true })
  idempotencyKey?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
