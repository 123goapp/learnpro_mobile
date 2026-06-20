// get-progress-path.handler.ts
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EvaluationHistory } from '../entities/evalution-history.entity';
import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { GetProgressPathQuery } from '../query/get-progress-path.query';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheService } from 'src/common/cache/cache.service';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { EvaluationService } from './evaluation.service';
import { StreakService } from '@modules/streak/services/streak.service';
import { RankService } from '@modules/rank/services/rank.service';

export interface ProgressPathPoint {
  label: string; // D1-D7 | W1-W4 | M1-M6
  score: number | null;
}

export interface ProgressEvaluation {
  type: 'week' | 'month' | '6months';
  progress: GetProgressPathResult;
}

export interface ProgressOverall {
  evaluations: ProgressEvaluation[];
  scores: any;
  streak: any;
  ranks: any;
}

export interface GetProgressPathResult {
  points: ProgressPathPoint[];
}

@Injectable()
export class GetProgressPathHandler {
  constructor(
    @InjectRepository(EvaluationHistory)
    private readonly evaluationHistoryRepo: Repository<EvaluationHistory>,
    private readonly cacheService: CacheService,
    private readonly evaluationService: EvaluationService,
    private readonly streakService: StreakService,
    // forwardRef: vòng EvaluationModule ↔ RankModule (2026-06-19, rank inject ngược
    // EvaluationService cho điểm per-level leaderboard).
    @Inject(forwardRef(() => RankService))
    private readonly rankService: RankService,
  ) {}

  async execute(query: GetProgressPathQuery): Promise<ProgressOverall> {
    const { userId } = query;
    const cacheKey = CacheKeyRegistry.progressPathEvaluation(userId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.evaluationHistory(), async () => {
      const [scores, week, month, sixMonths, streak, ranks] = await Promise.all([
        this.evaluationService.getEvaluationSnapshot(userId),
        this.getWeeklyProgress(userId),
        this.getMonthlyProgress(userId),
        this.getSixMonthsProgress(userId),
        this.streakService.getStreakInfo(userId),
        this.rankService.getRankInfo(userId).catch(() => null),
      ]);

      return {
        scores,
        evaluations: [
          { type: 'week', progress: week },
          { type: 'month', progress: month },
          { type: '6months', progress: sixMonths },
        ],
        streak,
        ranks,
      };
    });
  }

  // 7 ngày gần nhất, mỗi điểm = avg finalScore trong ngày đó
  async getWeeklyProgress(userId: string): Promise<GetProgressPathResult> {
    const rows = await this.evaluationHistoryRepo
      .createQueryBuilder('eh')
      .select("DATE(eh.created_at AT TIME ZONE 'UTC')", 'day')
      .addSelect('AVG(eh.final_score)', 'avg_score')
      .where('eh.user_id = :userId', { userId })
      .andWhere('eh.final_score IS NOT NULL')
      .groupBy("DATE(eh.created_at AT TIME ZONE 'UTC')")
      .orderBy('day', 'DESC')
      .limit(7)
      .getRawMany<{ day: string; avg_score: string }>();

    // Đảo lại để tăng dần thời gian
    rows.reverse();

    const points: ProgressPathPoint[] = Array.from({ length: 7 }, (_, i) => ({
      label: `D${i + 1}`,
      score: rows[i] ? parseFloat(rows[i].avg_score) : null,
    }));

    return { points };
  }

  // 4 tuần gần nhất, mỗi điểm = avg finalScore trong tuần đó
  async getMonthlyProgress(userId: string): Promise<GetProgressPathResult> {
    const rows = await this.evaluationHistoryRepo
      .createQueryBuilder('eh')
      .select("DATE_TRUNC('week', eh.created_at AT TIME ZONE 'UTC')", 'week_start')
      .addSelect('AVG(eh.final_score)', 'avg_score')
      .where('eh.user_id = :userId', { userId })
      .andWhere('eh.final_score IS NOT NULL')
      .groupBy("DATE_TRUNC('week', eh.created_at AT TIME ZONE 'UTC')")
      .orderBy('week_start', 'DESC')
      .limit(4)
      .getRawMany<{ week_start: string; avg_score: string }>();

    rows.reverse();

    const points: ProgressPathPoint[] = Array.from({ length: 4 }, (_, i) => ({
      label: `W${i + 1}`,
      score: rows[i] ? parseFloat(rows[i].avg_score) : null,
    }));

    return { points };
  }

  // 6 tháng gần nhất, mỗi điểm = avg finalScore trong tháng đó
  async getSixMonthsProgress(userId: string): Promise<GetProgressPathResult> {
    const rows = await this.evaluationHistoryRepo
      .createQueryBuilder('eh')
      .select("DATE_TRUNC('month', eh.created_at AT TIME ZONE 'UTC')", 'month_start')
      .addSelect('AVG(eh.final_score)', 'avg_score')
      .where('eh.user_id = :userId', { userId })
      .andWhere('eh.final_score IS NOT NULL')
      .groupBy("DATE_TRUNC('month', eh.created_at AT TIME ZONE 'UTC')")
      .orderBy('month_start', 'DESC')
      .limit(6)
      .getRawMany<{ month_start: string; avg_score: string }>();

    rows.reverse();

    const points: ProgressPathPoint[] = Array.from({ length: 6 }, (_, i) => ({
      label: `M${i + 1}`,
      score: rows[i] ? parseFloat(rows[i].avg_score) : null,
    }));

    return { points };
  }
}
