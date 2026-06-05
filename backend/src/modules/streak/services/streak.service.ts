import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import moment from 'moment-timezone';
import { Cron } from '@nestjs/schedule';
import { User } from '@modules/user/entities/user.entity';
import { UserStreak } from '../entities/user-streak.entity';
import { CoinService } from '@modules/coin/services/coin.service';
import {
  CoinTransaction,
  CoinTransactionSource,
  CoinTransactionType,
} from '@modules/coin/entities/coin-transaction.entity';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';

const DEFAULT_TIMEZONE = 'GMT+7';
const GRACE_HOUR = 2;
const GMT_REGEX = /^GMT([+-])(\d{1,2})$/;

@Injectable()
export class StreakService {
  constructor(
    @InjectRepository(UserStreak)
    private readonly streakRepo: Repository<UserStreak>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(CoinTransaction)
    private readonly coinTxRepo: Repository<CoinTransaction>,
    private readonly coinService: CoinService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly dataSource: DataSource,
  ) {}

  private normalizeTimezone(input?: string | null) {
    const normalized = (input ?? DEFAULT_TIMEZONE).replace(/\s+/g, '').toUpperCase();
    return GMT_REGEX.test(normalized) ? normalized : DEFAULT_TIMEZONE;
  }

  private parseTimezoneOffsetHours(timeZone: string) {
    const match = this.normalizeTimezone(timeZone).match(GMT_REGEX);
    if (!match) return 7;
    const sign = match[1] === '+' ? 1 : -1;
    const hours = Number(match[2]);
    if (!Number.isFinite(hours) || hours > 14) return 7;
    return sign * hours;
  }

  private toMomentTimezone(timeZone?: string | null) {
    const offsetHours = this.parseTimezoneOffsetHours(timeZone ?? DEFAULT_TIMEZONE);
    return `Etc/GMT${offsetHours >= 0 ? '-' : '+'}${Math.abs(offsetHours)}`;
  }

  private async resolveUserTimezone(userId: string, override?: string) {
    if (override) return this.normalizeTimezone(override);
    const user = await this.userRepo.findOne({ where: { id: userId }, select: ['id', 'timeZone'] });
    return this.normalizeTimezone(user?.timeZone ?? DEFAULT_TIMEZONE);
  }

  private getLocalDateKey(date: Date, timeZone?: string) {
    const local = moment(date).tz(this.toMomentTimezone(timeZone));
    const adjusted = local.hour() < GRACE_HOUR ? local.subtract(1, 'day') : local;
    return adjusted.format('YYYY-MM-DD');
  }

  private async getOrCreate(userId: string) {
    let streak = await this.streakRepo.findOne({ where: { userId } });
    if (!streak) {
      const user = await this.userRepo.findOne({ where: { id: userId } });
      if (!user) throw new NotFoundException('User not found');
      streak = this.streakRepo.create({
        userId,
        streakDays: 0,
        longestStreak: 0,
        streakFreezeRemaining: 0,
        lastSessionDate: null,
        coinBalance: Number(user.balance ?? 0),
        recordDates: [],
      });
      await this.streakRepo.save(streak);
    }
    return streak;
  }

  async getStreakInfo(userId: string) {
    const streak = await this.getOrCreate(userId);
    const userTimezone = await this.resolveUserTimezone(userId);
    const tz = this.toMomentTimezone(userTimezone);
    const today = moment.tz(this.getLocalDateKey(new Date(), userTimezone), 'YYYY-MM-DD', tz);
    const weekStart = today.clone().startOf('week');
    const weekEnd = today.clone().endOf('week');
    const recordDates = Array.isArray(streak.recordDates) ? streak.recordDates : [];
    const weekRecords = recordDates.filter((d) =>
      moment.tz(d, 'YYYY-MM-DD', tz).isBetween(weekStart, weekEnd, 'day', '[]'),
    );
    return {
      userId: streak.userId,
      streakDays: streak.streakDays ?? 0,
      longestStreak: streak.longestStreak ?? 0,
      lastSessionDate: streak.lastSessionDate ?? null,
      streakFreezeRemaining: streak.streakFreezeRemaining ?? 0,
      coinBalance: streak.coinBalance ?? 0,
      recordDates: weekRecords,
    };
  }

  private normalizeDates(dates: string[], tz: string): string[] {
    return Array.from(new Set((dates ?? []).filter(Boolean)))
      .filter((d) => moment.tz(d, 'YYYY-MM-DD', true, tz).isValid())
      .sort((a, b) => moment.tz(a, 'YYYY-MM-DD', tz).diff(moment.tz(b, 'YYYY-MM-DD', tz)));
  }

  async freezeByDate(userId: string, targetDate: string, timeZone?: string) {
    if (!moment(targetDate, 'YYYY-MM-DD', true).isValid()) {
      throw new BadRequestException('Invalid targetDate format, expected YYYY-MM-DD');
    }

    const userTimezone = await this.resolveUserTimezone(userId, timeZone);
    const tz = this.toMomentTimezone(userTimezone);
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const user = await queryRunner.manager.findOne(User, { where: { id: userId } });
      if (!user) throw new NotFoundException('User not found');

      const streak = await queryRunner.manager.findOne(UserStreak, {
        where: { userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!streak) throw new NotFoundException('Streak not found');

      const sorted = this.normalizeDates(streak.recordDates ?? [], tz);
      const freezeDateKey = targetDate;

      if (sorted.includes(freezeDateKey)) {
        throw new BadRequestException('Selected date already recorded');
      }

      const freezeMoment = moment.tz(freezeDateKey, 'YYYY-MM-DD', tz);
      const todayMoment = moment.tz(
        this.getLocalDateKey(new Date(), userTimezone),
        'YYYY-MM-DD',
        tz,
      );
      if (freezeMoment.isAfter(todayMoment, 'day')) {
        throw new BadRequestException('Cannot freeze a future date');
      }

      const weekStart = todayMoment.clone().startOf('week');
      const weekEnd = todayMoment.clone().endOf('week');
      if (!freezeMoment.isBetween(weekStart, weekEnd, 'day', '[]')) {
        throw new BadRequestException('Selected date must be in the current week');
      }

      const currentBalance = Number(user.balance ?? 0);
      const freezeCost = 50;
      if (currentBalance < freezeCost) {
        throw new BadRequestException('Insufficient coin balance');
      }

      const nextBalance = currentBalance - freezeCost;
      user.balance = nextBalance.toFixed(2);
      streak.coinBalance = nextBalance;

      const mergedDates = this.normalizeDates([...sorted, freezeDateKey], tz);
      streak.recordDates = mergedDates;

      const todayKey = this.getLocalDateKey(new Date(), userTimezone);
      let recalculated = 0;
      if (mergedDates.includes(todayKey)) {
        let cursor = moment.tz(todayKey, 'YYYY-MM-DD', tz);
        while (mergedDates.includes(cursor.format('YYYY-MM-DD'))) {
          recalculated += 1;
          cursor = cursor.subtract(1, 'day');
        }
      }
      streak.streakDays = recalculated;
      if (streak.streakDays > (streak.longestStreak ?? 0)) {
        streak.longestStreak = streak.streakDays;
      }

      await queryRunner.manager.save(user);
      await queryRunner.manager.save(streak);
      await queryRunner.manager.save(
        this.coinTxRepo.create({
          userId,
          amount: -freezeCost,
          type: CoinTransactionType.DEBIT,
          source: CoinTransactionSource.SPEND_STREAK_FREEZE,
        }),
      );

      await queryRunner.commitTransaction();
      await this.cacheInvalidation.invalidateProgressEvaluation(userId);

      return {
        userId: streak.userId,
        streakDays: streak.streakDays ?? 0,
        longestStreak: streak.longestStreak ?? 0,
        lastSessionDate: streak.lastSessionDate ?? null,
        streakFreezeRemaining: streak.streakFreezeRemaining ?? 0,
        coinBalance: streak.coinBalance ?? 0,
        recordDates: mergedDates,
        freezeDate: freezeDateKey,
      };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async recordSessionComplete(userId: string, timeZone?: string) {
    const streak = await this.getOrCreate(userId);
    const userTimezone = await this.resolveUserTimezone(userId, timeZone);
    const todayKey = this.getLocalDateKey(new Date(), userTimezone);

    if (streak.lastSessionDate === todayKey) {
      if (!streak.recordDates?.includes(todayKey)) {
        streak.recordDates = [...(streak.recordDates ?? []), todayKey];
        await this.streakRepo.save(streak);
        await this.cacheInvalidation.invalidateProgressEvaluation(userId);
      }
      return streak;
    }

    const tz = this.toMomentTimezone(userTimezone);
    const lastKey = streak.lastSessionDate;
    const lastDate = lastKey ? moment.tz(lastKey, 'YYYY-MM-DD', tz) : null;
    const todayDate = moment.tz(todayKey, 'YYYY-MM-DD', tz);
    const diffDays = lastDate ? todayDate.diff(lastDate, 'days') : null;

    if (diffDays === 1) {
      streak.streakDays += 1;
    } else if (diffDays === null) {
      streak.streakDays = 1;
    } else if (diffDays > 1) {
      if ((streak.streakFreezeRemaining ?? 0) > 0) {
        streak.streakFreezeRemaining -= 1;
      } else {
        streak.streakDays = 1;
      }
    }

    if (streak.streakDays > (streak.longestStreak ?? 0)) {
      streak.longestStreak = streak.streakDays;
    }

    streak.lastSessionDate = todayKey;
    if (!streak.recordDates?.includes(todayKey)) {
      streak.recordDates = [...(streak.recordDates ?? []), todayKey];
    }

    await this.streakRepo.save(streak);
    await this.cacheInvalidation.invalidateProgressEvaluation(userId);

    if (streak.streakDays === 7) {
      await this.coinService.applyBySource(userId, CoinTransactionSource.STREAK_MILESTONE_7);
    }
    if (streak.streakDays === 30) {
      await this.coinService.applyBySource(userId, CoinTransactionSource.STREAK_MILESTONE_30);
    }

    return streak;
  }

  /**
   * Bug 2026-06-05: advance the daily streak when the user FINISHES a tab —
   * but ONLY if they were actually scored TODAY. The tab result endpoints
   * (result/learning|speak|roleplay) call this; the "studied today" gate (an
   * `evaluation_histories` row whose LOCAL date == today, same TZ + 2h grace as
   * the streak day boundary) means re-viewing an OLD result, or merely opening
   * the app on a later day, does NOT inflate the streak. Best-effort: any error
   * is swallowed by the caller; idempotent (recordSessionComplete guards
   * lastSessionDate). Returns the streak row when advanced, else null.
   */
  async recordSessionCompleteIfStudiedToday(userId: string, timeZone?: string) {
    if (!userId) return null;
    const userTimezone = await this.resolveUserTimezone(userId, timeZone);
    const todayKey = this.getLocalDateKey(new Date(), userTimezone);

    const rows = (await this.dataSource.query(
      `SELECT MAX(created_at) AS "lastAt" FROM "evaluation_histories" WHERE user_id = $1`,
      [userId],
    )) as Array<{ lastAt: string | Date | null }>;
    const lastAtRaw = rows?.[0]?.lastAt ?? null;
    if (!lastAtRaw) return null;

    const lastAt = lastAtRaw instanceof Date ? lastAtRaw : new Date(lastAtRaw);
    if (Number.isNaN(lastAt.getTime())) return null;

    // Only count it as "studied today" when the most recent scored activity
    // falls on the current local streak-day.
    if (this.getLocalDateKey(lastAt, userTimezone) !== todayKey) return null;

    return this.recordSessionComplete(userId, userTimezone);
  }

  @Cron('10 2 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async dailyReset() {
    const all = await this.streakRepo.find();
    for (const streak of all) {
      const userTimezone = await this.resolveUserTimezone(streak.userId);
      const tz = this.toMomentTimezone(userTimezone);
      const todayKey = this.getLocalDateKey(new Date(), userTimezone);
      const today = moment.tz(todayKey, 'YYYY-MM-DD', tz);
      const yesterdayKey = today.clone().subtract(1, 'day').format('YYYY-MM-DD');

      if (!streak.lastSessionDate) {
        if (streak.streakDays !== 0) {
          streak.streakDays = 0;
          await this.streakRepo.save(streak);
          await this.cacheInvalidation.invalidateProgressEvaluation(streak.userId);
        }
        continue;
      }

      const lastDate = moment.tz(streak.lastSessionDate, 'YYYY-MM-DD', tz);
      const diffDays = today.diff(lastDate, 'days');

      if (diffDays >= 2 && streak.lastSessionDate !== yesterdayKey) {
        if ((streak.streakFreezeRemaining ?? 0) > 0) {
          streak.streakFreezeRemaining -= 1;
          await this.streakRepo.save(streak);
          await this.cacheInvalidation.invalidateProgressEvaluation(streak.userId);
        } else {
          streak.streakDays = 0;
          await this.streakRepo.save(streak);
          await this.cacheInvalidation.invalidateProgressEvaluation(streak.userId);
        }
      }
    }
  }
}
