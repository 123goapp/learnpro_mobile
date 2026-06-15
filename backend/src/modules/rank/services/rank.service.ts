import { UserEvaluationSummary } from '@modules/evaluation/entities/user-evaluation-summary.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { User } from '@modules/user/entities/user.entity';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import moment from 'moment';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { Level } from 'src/common/enums/level.enum';
import { In, Repository } from 'typeorm';
import { RankHistory } from '../entities/rank-history.entity';

const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE || 'Asia/Bangkok';

@Injectable()
export class RankService {
  constructor(
    @InjectRepository(RankHistory)
    private readonly rankRepo: Repository<RankHistory>,
    @InjectRepository(UserEvaluationSummary)
    private readonly userEvalRepo: Repository<UserEvaluationSummary>,
    @InjectRepository(Profile)
    private readonly profileRepo: Repository<Profile>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  private async computeCurrentScores(): Promise<
    Array<{ userId: string; score: number; level: Level }>
  > {
    const profiles = await this.profileRepo.find({
      select: ['userId', 'level'],
    });
    if (profiles.length === 0) return [];

    const summaries = await this.userEvalRepo.find({
      select: ['userId', 'totalScore', 'mappedLevel'],
    });
    const summaryMap = new Map(summaries.map((summary) => [summary.userId, summary]));

    return profiles
      .map((profile) => {
        const summary = summaryMap.get(profile.userId);
        const level = summary?.mappedLevel ?? profile.level;
        if (!level) return null;

        return {
          userId: profile.userId,
          score: Number(summary?.totalScore ?? 0),
          level,
        };
      })
      .filter((item): item is { userId: string; score: number; level: Level } => item !== null);
  }

  @Cron('5 * * * *', { timeZone: DEFAULT_TIMEZONE })
  async snapshotDailyRank() {
    const scores = await this.computeCurrentScores();
    if (scores.length === 0) return;

    const pools = new Map<Level, Array<{ userId: string; score: number }>>();
    for (const s of scores) {
      if (!pools.has(s.level)) pools.set(s.level, []);
      pools.get(s.level)!.push(s);
    }

    const snapshotAt = moment.utc().toDate();
    const records: RankHistory[] = [];
    for (const [level, list] of pools.entries()) {
      const sorted = list.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.userId.localeCompare(b.userId);
      });
      const total = sorted.length;
      sorted.forEach((item, idx) => {
        records.push(
          this.rankRepo.create({
            userId: item.userId,
            rankPosition: idx + 1,
            totalUsers: total,
            cefrLevel: level,
            score: item.score,
            createdAt: snapshotAt,
          }),
        );
      });
    }

    if (records.length > 0) {
      await this.rankRepo.save(records);
      await Promise.all(
        [...new Set(records.map((record) => record.userId))].map((userId) =>
          this.cacheInvalidation.invalidateProgressEvaluation(userId),
        ),
      );
    }
  }

  async getRankInfo(userId: string) {
    const latest = await this.rankRepo.findOne({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
    if (!latest) {
      throw new NotFoundException('Rank not found');
    }

    const sevenDaysAgo = moment.utc(latest.createdAt).subtract(7, 'days').toDate();
    const prev = await this.rankRepo
      .createQueryBuilder('r')
      .where('r.userId = :userId', { userId })
      .andWhere('r.createdAt <= :ts', { ts: sevenDaysAgo })
      .orderBy('r.createdAt', 'DESC')
      .getOne();

    const deltaRank = prev && prev.rankPosition ? prev.rankPosition - latest.rankPosition : null;

    const percentile =
      latest.totalUsers > 0
        ? Math.max(0, Math.min(1, 1 - (latest.rankPosition - 1) / latest.totalUsers))
        : 0;

    const next = await this.rankRepo.findOne({
      where: {
        cefrLevel: latest.cefrLevel,
        createdAt: latest.createdAt,
        rankPosition: latest.rankPosition - 1,
      },
      order: { createdAt: 'DESC' },
    });

    const nextMilestoneScore = next?.score ?? null;

    const topRankers = await this.getTopRankers(3, latest.cefrLevel, latest.createdAt);

    // 2026-06-14: trả name + avatar của chính user (hàng "vị trí của bạn") để FE
    // hiển thị mà không phải tự ghép từ session. Additive, FE-impact=0.
    const selfProfile = await this.profileRepo.findOne({
      where: { userId },
      select: ['userId', 'name'],
    });
    const selfAvatar = (await this.resolveAvatarMap([userId])).get(userId) ?? null;

    return {
      userId,
      name: selfProfile?.name ?? null,
      avatar: selfAvatar,
      cefrLevel: latest.cefrLevel,
      position: latest.rankPosition,
      totalUsers: latest.totalUsers,
      score: latest.score ?? 0,
      deltaRank,
      percentile,
      nextMilestoneScore,
      snapshotAt: latest.createdAt,
      topRankers,
    };
  }

  private async getTopRankers(limit: number, cefrLevel: number, snapshotAt: Date) {
    const rows = await this.rankRepo
      .createQueryBuilder('r')
      .where('r.cefrLevel = :cefrLevel', { cefrLevel })
      .andWhere('r.createdAt = :snapshotAt', { snapshotAt })
      .orderBy('r.rankPosition', 'ASC')
      .addOrderBy('r.score', 'DESC')
      .limit(limit)
      .getMany();

    // Bug 2 (2026-06-11): leaderboard thiếu tên → FE hiện "Người dùng @ID".
    // Resolve display name từ profiles theo userId.
    const userIds = rows.map((r) => r.userId);
    const profiles = userIds.length
      ? await this.profileRepo.find({
          where: { userId: In(userIds) },
          select: ['userId', 'name'],
        })
      : [];
    const nameMap = new Map(profiles.map((p) => [p.userId, p.name]));

    // 2026-06-14: leaderboard thiếu AVATAR → FE không hiển thị ảnh các ranker.
    // Resolve avatar từ users.avatar_url theo userId (additive, FE-impact=0).
    const avatarMap = await this.resolveAvatarMap(userIds);

    return rows.map((r) => ({
      userId: r.userId,
      name: nameMap.get(r.userId) ?? null,
      avatar: avatarMap.get(r.userId) ?? null,
      cefrLevel: r.cefrLevel,
      position: r.rankPosition,
      totalUsers: r.totalUsers,
      score: r.score ?? 0,
      snapshotAt: r.createdAt,
    }));
  }

  /** Map userId → avatar URL (users.avatar_url). Best-effort; null khi thiếu. */
  private async resolveAvatarMap(userIds: string[]): Promise<Map<string, string | null>> {
    if (!userIds.length) return new Map();
    const users = await this.userRepo.find({
      where: { id: In(userIds) },
      select: ['id', 'avatarUrl'],
    });
    return new Map(users.map((u) => [u.id as string, u.avatarUrl ?? null]));
  }
}
