import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Like, Repository } from 'typeorm';

const DAILY_LOGIN_REWARD = 2;
import { User } from '@modules/user/entities/user.entity';
import { UserStreak } from '@modules/streak/entities/user-streak.entity';
import { DEFAULT_TIMEZONE, getLocalMoment } from 'src/common/utils/timezone.util';
import {
  CoinTransaction,
  CoinTransactionSource,
  CoinTransactionType,
} from '../entities/coin-transaction.entity';
import { CoinHistoryQueryDto } from '../dtos/coin-history-query.dto';
import { SpendCoinDto } from '../dtos/spend-coin.dto';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { EventEmitter2 } from '@nestjs/event-emitter';

/** Event reward-status phát để CHOKE-POINT (learning/roleplay) grant on-demand (verify hoàn thành + idempotent). */
export const COIN_COMPLETION_ENSURE_EVENT = 'coin.completion.ensure';

@Injectable()
export class CoinService {
  constructor(
    @InjectRepository(CoinTransaction)
    private readonly txRepo: Repository<CoinTransaction>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserStreak)
    private readonly streakRepo: Repository<UserStreak>,
    private readonly dataSource: DataSource,
    private readonly logger: WinstonLoggerService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  getRank(balance: number) {
    if (balance >= 5000) return 'Bạch Kim';
    if (balance >= 2500) return 'Vàng';
    if (balance >= 1000) return 'Bạc';
    return 'Đồng';
  }

  async getUserBalance(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const balance = Number(user.balance ?? 0);
    return { balance, rank: this.getRank(balance) };
  }

  async getUserCoins(userId: string, query: CoinHistoryQueryDto) {
    const { balance, rank } = await this.getUserBalance(userId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;

    // Bug 2026-06-11: mỗi dòng lịch sử cần "SỐ DƯ TÍCH LUỸ TẠI THỜI ĐIỂM giao
    // dịch" (balanceAfter), KHÔNG phải tổng hiện tại (trước FE gán `balance`
    // global cho mọi dòng → cả 3 dòng đều =12). Tính cumulative sum theo thứ tự
    // thời gian bằng window function trong SUBQUERY (chạy trên TOÀN BỘ tx của
    // user) rồi mới phân trang DESC bên ngoài → đúng kể cả khi phân trang
    // (running balance không bị reset theo từng trang).
    const offset = (page - 1) * limit;
    const total = await this.txRepo.count({ where: { userId } });
    const rawItems: Array<Record<string, unknown>> = await this.txRepo.manager.query(
      `SELECT sub.id,
              sub.amount,
              sub.type,
              sub.source,
              sub.idempotency_key AS "idempotencyKey",
              sub."createdAt",
              sub.balance_after  AS "balanceAfter"
       FROM (
         SELECT t.*,
                SUM(t.amount) OVER (ORDER BY t."createdAt" ASC, t.id ASC) AS balance_after
         FROM coin_transactions t
         WHERE t.user_id = $1
       ) sub
       ORDER BY sub."createdAt" DESC, sub.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset],
    );
    const items = rawItems.map((r) => ({
      id: r.id,
      amount: Number(r.amount),
      type: r.type,
      source: r.source,
      idempotencyKey: r.idempotencyKey ?? null,
      createdAt: r.createdAt,
      // Số dư coin NGAY SAU giao dịch này (tích luỹ từ đầu theo thời gian).
      balanceAfter: Number(r.balanceAfter),
    }));

    // ✅ Gộp tổng coins theo từng source/type
    const summaryRaw = await this.txRepo
      .createQueryBuilder('tx')
      .select('tx.source', 'source')
      .addSelect('SUM(tx.amount)', 'total')
      .addSelect('COUNT(*)', 'count')
      .where('tx.userId = :userId', { userId })
      .groupBy('tx.source')
      .getRawMany();

    const summary = summaryRaw.map((row) => ({
      source: row.source as CoinTransactionSource,
      total: Number(row.total),
      count: Number(row.count),
    }));

    return {
      balance,
      rank,
      summary, // ✅ tổng theo từng type
      transactions: items,
      pagination: {
        page,
        limit,
        total,
      },
    };
  }

  private async ensureStreakRow(userId: string) {
    let streak = await this.streakRepo.findOne({ where: { userId } });
    if (!streak) {
      streak = this.streakRepo.create({
        userId,
        streakDays: 0,
        longestStreak: 0,
        streakFreezeRemaining: 0,
        coinBalance: 0,
      });
      await this.streakRepo.save(streak);
    }
    return streak;
  }

  private readonly sourceAmountMap: Partial<Record<CoinTransactionSource, number>> = {
    [CoinTransactionSource.DAILY_LOGIN]: 2,
    [CoinTransactionSource.STREAK_MILESTONE_7]: 50,
    [CoinTransactionSource.STREAK_MILESTONE_30]: 200,
    [CoinTransactionSource.SPEND_STREAK_FREEZE]: -50,
    [CoinTransactionSource.SPEND_BONUS_LESSON]: -30,
    [CoinTransactionSource.SPEND_ROLEPLAY_HINT]: -10,
    [CoinTransactionSource.SPEND_HINT]: -10,
    [CoinTransactionSource.COMPLETE_LESSON_LEARN]: 5,
    [CoinTransactionSource.COMPLETE_LESSON_SPEAK]: 5,
    [CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY]: 10,
    [CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED]: 30, // RolePlay bottom-bar/My RolePlay
    [CoinTransactionSource.COMPLETE_ALL_TABS]: 20,
    // 2026-06-22: milestone "đạt điểm TỔNG >= 90 lần đầu" → +20 (đổi từ 80; FE poll source này).
    [CoinTransactionSource.PRONUNCIATION_MILESTONE_80]: 20,
    [CoinTransactionSource.SCORE_MILESTONE_90]: 20, // deployed f849ffc, nay KHÔNG dùng (giữ additive)
  };

  private resolveAmount(source: CoinTransactionSource, amountOverride?: number) {
    if (source === CoinTransactionSource.SPEND_CHARACTER) {
      if (amountOverride === undefined || amountOverride === null || amountOverride <= 0) {
        throw new BadRequestException('Amount is required for SPEND_CHARACTER');
      }
      return -Math.abs(amountOverride);
    }

    // STANDALONE roleplay completion grants +30 (vs the learning-path default
    // +10). Every grant site passes the intended amount as `amountOverride`
    // (30 for non-LEARNING, undefined for LEARNING). Previously this override
    // was dropped here, so the DB only ever credited the +10 default while the
    // FE displayed +30 → mismatch. Honor a positive override for this source so
    // the credited coin matches the FE-displayed reward; LEARNING-path roleplay
    // passes no override and still falls through to the +10 default.
    if (
      source === CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY &&
      amountOverride !== undefined &&
      amountOverride !== null &&
      amountOverride > 0
    ) {
      return amountOverride;
    }

    const amount = this.sourceAmountMap[source];
    if (amount === undefined) {
      throw new BadRequestException(`Source ${source} is not configured`);
    }
    return amount;
  }

  private isHintSource(source: CoinTransactionSource) {
    return (
      source === CoinTransactionSource.SPEND_HINT ||
      source === CoinTransactionSource.SPEND_ROLEPLAY_HINT
    );
  }

  private async hasRecentTransaction(
    userId: string,
    source: CoinTransactionSource,
    dedupeWindowMs: number,
  ) {
    const since = new Date(Date.now() - dedupeWindowMs);
    const existing = await this.txRepo
      .createQueryBuilder('tx')
      .where('tx.userId = :userId', { userId })
      .andWhere('tx.source = :source', { source })
      .andWhere('tx.createdAt >= :since', { since })
      .getCount();
    return existing > 0;
  }

  /**
   * Returns true when a transaction carrying this idempotency key already
   * exists. Used to make one-time grants safe against re-hits.
   */
  private async hasTransactionWithKey(idempotencyKey: string) {
    const existing = await this.txRepo
      .createQueryBuilder('tx')
      .where('tx.idempotencyKey = :idempotencyKey', { idempotencyKey })
      .getCount();
    return existing > 0;
  }

  async applyBySource(
    userId: string,
    source: CoinTransactionSource,
    amountOverride?: number,
    dedupeWindowMs?: number,
    idempotencyKey?: string,
  ) {
    const amount = this.resolveAmount(source, amountOverride);

    if (dedupeWindowMs && this.isHintSource(source)) {
      const isDuplicated = await this.hasRecentTransaction(userId, source, dedupeWindowMs);
      if (isDuplicated) {
        const user = await this.userRepo.findOne({ where: { id: userId }, select: ['balance'] });
        const balance = Number(user?.balance ?? 0);
        return { balance, rank: this.getRank(balance) };
      }
    }

    // ✅ Bug 3: idempotent grant. If a transaction with this key already exists
    // (the result screen was re-hit on open/close/re-open), do NOT touch the
    // balance — just echo the current value. This keeps one-time completion
    // rewards exactly-once and prevents the balance from drifting by ±reward.
    if (idempotencyKey && (await this.hasTransactionWithKey(idempotencyKey))) {
      const user = await this.userRepo.findOne({ where: { id: userId }, select: ['balance'] });
      const balance = Number(user?.balance ?? 0);
      return { balance, rank: this.getRank(balance) };
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const user = await queryRunner.manager.findOne(User, { where: { id: userId } });
      if (!user) throw new NotFoundException('User not found');

      const streak = await this.ensureStreakRow(userId);
      const currentBalance = Number(user.balance ?? 0);
      const nextBalance = currentBalance + amount;

      if (nextBalance < 0) {
        throw new BadRequestException('Insufficient coin balance');
      }

      user.balance = nextBalance.toFixed(2);
      streak.coinBalance = nextBalance;

      await queryRunner.manager.save(user);
      await queryRunner.manager.save(streak);
      await queryRunner.manager.save(
        this.txRepo.create({
          userId,
          amount,
          type: amount >= 0 ? CoinTransactionType.CREDIT : CoinTransactionType.DEBIT,
          source,
          idempotencyKey: idempotencyKey ?? null,
        }),
      );

      await queryRunner.commitTransaction();
      await this.cacheInvalidation.invalidateUserAggregates(userId);
      return { balance: nextBalance, rank: this.getRank(nextBalance) };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      // ✅ Bug 3: a concurrent first grant may have inserted the same key
      // between our pre-check and commit (the partial UNIQUE index rejects the
      // second insert). Treat that as a successful no-op idempotent grant
      // rather than surfacing a DB error.
      if (idempotencyKey && this.isUniqueViolation(err)) {
        const user = await this.userRepo.findOne({ where: { id: userId }, select: ['balance'] });
        const balance = Number(user?.balance ?? 0);
        return { balance, rank: this.getRank(balance) };
      }
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Grant a one-time reward keyed by `idempotencyKey`. Repeated calls with the
   * same key never change the balance again. Thin wrapper over `applyBySource`
   * so all completion call sites share the same exactly-once semantics.
   */
  async applyBySourceOnce(
    userId: string,
    source: CoinTransactionSource,
    idempotencyKey: string,
    amountOverride?: number,
  ) {
    return this.applyBySource(userId, source, amountOverride, undefined, idempotencyKey);
  }

  /**
   * 2026-06-22: Trạng thái thưởng HOÀN THÀNH cho FE màn "nhận coin".
   *
   * Bug: FE cũ poll getCoins tìm "tx MỚI kể từ receive()" → RACE với grant ở choke-point
   * (grant nằm ở request/thời điểm KHÁC + idempotent + buffer 5') → lúc lỗi lúc không.
   *
   * READ-ONLY + DETERMINISTIC: kiểm tra coin của (source, lessonId) ĐÃ grant chưa (qua
   * idempotency_key `complete_*:${userId}:${lessonId}:a%` — khớp key choke-point MỌI attempt).
   * Grant vẫn nằm ở choke-point (đã verify hoàn thành) → endpoint KHÔNG tự grant → an toàn,
   * KHÔNG exploit "claim coin bài chưa học". FE đọc `rewarded` → biết CHẮC coin đã cộng.
   */
  async getCompletionRewardStatus(
    userId: string,
    source: CoinTransactionSource,
    lessonId?: number,
  ): Promise<{ rewarded: boolean; amount: number; balanceAfter: number }> {
    const amount = this.sourceAmountMap[source] ?? 0;

    // Milestone "đạt điểm TỔNG >= 90" — one-time/user, grant qua applyBySource (idempotency_key NULL)
    // → check theo SOURCE (không lesson-keyed). FE màn nhận coin gọi không cần lessonId.
    if (source === CoinTransactionSource.PRONUNCIATION_MILESTONE_80) {
      const hit = await this.txRepo.findOne({ where: { userId, source }, select: ['id'] });
      const { balance } = await this.getUserBalance(userId);
      return { rewarded: !!hit, amount, balanceAfter: balance };
    }

    const prefixBySource: Partial<Record<CoinTransactionSource, string>> = {
      [CoinTransactionSource.COMPLETE_LESSON_LEARN]: 'complete_learn',
      [CoinTransactionSource.COMPLETE_LESSON_SPEAK]: 'complete_speak',
      [CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY]: 'complete_roleplay',
      [CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED]: 'complete_roleplay', // bottom-bar/My RolePlay (cùng key prefix)
      [CoinTransactionSource.COMPLETE_ALL_TABS]: 'complete_all_tabs',
    };
    const prefix = prefixBySource[source];
    if (!prefix) {
      throw new BadRequestException('UNSUPPORTED_REWARD_SOURCE');
    }
    if (!lessonId) {
      throw new BadRequestException('lessonId required for completion reward');
    }
    // Match theo (source, idempotency_key): bottom-bar roleplay grant dưới source RIÊNG
    // STANDALONE_ROLEPLAY_COMPLETED → FE PHẢI query reward-status bằng đúng source này (distinct với
    // complete_lesson_roleplay LearnPath; FE update CoinSourceType). `:${lessonId}:a%` khớp ĐÚNG
    // lessonId (12 KHÔNG match 123) ở mọi attempt.
    //
    // 2026-06-24 — RESET re-grant. Key mang attempt (`...:a<attempt>`); reset BUMP attempt
    // (chat-roleplay-livekit.resetProgress) → hoàn thành lại = thưởng lại. Match `:a%` (MỌI attempt)
    // tìm thấy coin attempt CŨ → `existing` truthy → gate `if(!existing)` CHẶN emit grant-on-demand →
    // re-completion sau reset KHÔNG bao giờ được cộng. Với source ROLEPLAY (attempt nằm ở
    // history_roleplay_livekit) → resolve attempt HIỆN TẠI (MAX) + match ĐÚNG `:a<currentAttempt>`.
    // (learn/speak/all_tabs giữ `:a%` — attempt nguồn khác, ngoài scope.)
    const isRoleplaySource =
      source === CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED ||
      source === CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY;
    let roleplayCurrentKey = '';
    let roleplayDone = false;
    if (isRoleplaySource) {
      const rows = await this.txRepo.manager.query(
        `SELECT COALESCE(MAX(attempt), 1) AS att, bool_or("completionStatus" IS TRUE) AS done
           FROM history_roleplay_livekit WHERE "userId"::text = $1 AND "roleplayId" = $2`,
        [userId, lessonId],
      );
      const currentAttempt = Number(rows?.[0]?.att ?? 1);
      roleplayDone = rows?.[0]?.done === true;
      roleplayCurrentKey = `${prefix}:${userId}:${lessonId}:a${currentAttempt}`;
    }
    const findGrant = () =>
      this.txRepo.findOne({
        where: {
          userId,
          source,
          idempotencyKey: isRoleplaySource
            ? roleplayCurrentKey
            : Like(`${prefix}:${userId}:${lessonId}:a%`),
        },
        select: ['id'],
      });
    let existing = await findGrant();

    // GRANT-on-demand (fix lỗi "nhận coin báo lỗi" Tab1/Tab3/RolePlay): grant Learn/Roleplay fire ở
    // choke-point Home /learning — MUỘN hơn lúc FE poll reward-status (Speak grant sớm ở confirmNextWord
    // nên ít lỗi). reward-status READ-ONLY đua với grant → rewarded=false → lỗi. → Khi CHƯA grant, PHÁT
    // event cho listener (learning/roleplay) VERIFY hoàn thành server-side + grant idempotent NGAY (emitAsync
    // ĐỢI listener xong) rồi re-check. An toàn exploit: listener chỉ grant khi completionStatus=true thật.
    if (!existing) {
      // ROLEPLAY: grant TRỰC TIẾP attempt hiện tại (verify cs=true server-side → không exploit;
      // idempotent key KHÔNG chứa source → list-view grant sau trùng key = no-op). Deterministic,
      // KHÔNG phụ thuộc listener phân mảnh (catalog getAllDataRoleplay / learning / custom đọc attempt
      // stale HOẶC không phủ mọi loại roleplay → reset+re-complete trước đây không cộng coin).
      // NON-roleplay (learn/speak/all_tabs): emit cho listener choke-point như cũ.
      if (isRoleplaySource) {
        if (roleplayDone) {
          try {
            await this.applyBySourceOnce(userId, source, roleplayCurrentKey);
          } catch {
            // best-effort — lỗi grant KHÔNG chặn response
          }
        }
      } else {
        try {
          await this.eventEmitter.emitAsync(COIN_COMPLETION_ENSURE_EVENT, { userId });
        } catch {
          // best-effort — lỗi grant on-demand KHÔNG chặn response reward-status
        }
      }
      existing = await findGrant();
    }

    const { balance } = await this.getUserBalance(userId);
    // amount = sourceAmountMap[source] (đúng theo source FE query: standalone +30, lesson +10).
    return { rewarded: !!existing, amount, balanceAfter: balance };
  }

  private isUniqueViolation(err: unknown): boolean {
    // Postgres unique_violation = 23505 (driver surfaces it on `code`/`driverError`).
    const code =
      (err as { code?: string })?.code ??
      (err as { driverError?: { code?: string } })?.driverError?.code;
    return code === '23505';
  }

  async addCoins(userId: string, amount: number, source: CoinTransactionSource) {
    if (amount <= 0) throw new BadRequestException('Amount must be positive');
    return this.applyBySource(userId, source);
  }

  // 2026-06-12: timezone toàn cầu — dùng util chung (IANA DST-aware / offset /
  // GMT / locale), bỏ regex GMT-giờ-nguyên + default GMT+7. Khoảng ngày [start,
  // next-midnight) khớp truy vấn `createdAt >= startOfDay AND < endOfDay`.
  private getDayRangeByTimezone(now: Date, timeZone?: string | null) {
    const start = getLocalMoment(now, timeZone).startOf('day');
    return {
      startOfDay: start.toDate(),
      endOfDay: start.clone().add(1, 'day').toDate(),
    };
  }

  async grantDailyLoginIfEligible(userId: string, timeZone?: string) {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      select: ['id', 'balance', 'timeZone'],
    });
    const effectiveTimezone = timeZone ?? user?.timeZone ?? DEFAULT_TIMEZONE;

    const now = new Date();
    const { startOfDay, endOfDay } = this.getDayRangeByTimezone(now, effectiveTimezone);

    const existing = await this.txRepo
      .createQueryBuilder('tx')
      .where('tx.userId = :userId', { userId })
      .andWhere('tx.source = :source', { source: CoinTransactionSource.DAILY_LOGIN })
      .andWhere('tx.createdAt >= :startOfDay', { startOfDay })
      .andWhere('tx.createdAt < :endOfDay', { endOfDay })
      .getCount();

    if (existing > 0) {
      const balance = Number(user?.balance ?? 0);
      return { balance, rank: this.getRank(balance), rewarded: false };
    }

    const result = await this.applyBySource(
      userId,
      CoinTransactionSource.DAILY_LOGIN,
      DAILY_LOGIN_REWARD,
    );
    return { ...result, rewarded: true };
  }

  async spendCoins(dto: SpendCoinDto) {
    const t0 = Date.now();
    const res = await this.applyBySource(dto.userId, dto.source, dto.amount, dto.dedupeWindowMs);
    const t1 = Date.now();
    this.logger.log(`[CoinSpend] total_ms=${t1 - t0} source=${dto.source}`);
    return res;
  }

  async recordTransaction(payload: {
    userId: string;
    amount: number;
    source: CoinTransactionSource;
  }) {
    const tx = this.txRepo.create({
      userId: payload.userId,
      amount: payload.amount,
      source: payload.source,
      type: payload.amount >= 0 ? CoinTransactionType.CREDIT : CoinTransactionType.DEBIT, // ✅ tự động set theo dấu amount
    });
    return this.txRepo.save(tx);
  }
}
