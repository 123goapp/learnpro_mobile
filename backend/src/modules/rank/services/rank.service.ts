import { UserEvaluationSummary } from '@modules/evaluation/entities/user-evaluation-summary.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { User } from '@modules/user/entities/user.entity';
import { Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import moment from 'moment';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { Level } from 'src/common/enums/level.enum';
import { In, Repository } from 'typeorm';
import { RankHistory } from '../entities/rank-history.entity';
import { EvaluationService } from '@modules/evaluation/services/evaluation.service';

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
    // forwardRef: vòng EvaluationModule ↔ RankModule (progress-evaluation dùng
    // RankService; rank dùng getEvaluationSnapshot per-level cho leaderboard).
    @Inject(forwardRef(() => EvaluationService))
    private readonly evaluationService: EvaluationService,
  ) {}

  /**
   * Điểm + level hiện tại của (mỗi) user để xếp hạng.
   *
   * Bug 2026-06-19 (3 case màn Process/Leaderboard):
   *  - Case 1+3 LEVEL: group theo `profile.level` (level THẬT user chọn/học),
   *    KHÔNG theo `summary.mappedLevel` (điểm-suy-ra). → A1 user xếp A1 (không
   *    nhảy A2/B1); new user (chưa có điểm) vẫn vào nhóm level thật → thấy user
   *    cùng level. `mappedLevel=0` không còn lọc-rớt user khỏi pool.
   *  - Case 2 SCORE: score = điểm PER-LEVEL (`getEvaluationSnapshot(userId, level)
   *    .totalScoreCurrent`) = ĐÚNG hàm/giá trị Home hiển thị → Process khớp Home
   *    (hết lệch 49 vs 51), KHÔNG dùng global `totalScore`.
   *
   * `levelFilter`: chỉ tính cho 1 nhóm level (đường live-rank / cold-start =
   * Case 3 new-user) để KHÔNG tính per-level cho TOÀN BỘ user trên 1 request.
   * Cron snapshot gọi không filter (mọi level) — chạy nền.
   */
  private async computeCurrentScores(
    levelFilter?: Level,
  ): Promise<Array<{ userId: string; score: number; level: Level }>> {
    const profiles = await this.profileRepo.find({
      select: ['userId', 'level'],
    });
    if (profiles.length === 0) return [];

    const eligible = profiles.filter(
      (p) => p.level && (levelFilter == null || p.level === levelFilter),
    );

    const result: Array<{ userId: string; score: number; level: Level }> = [];
    for (const p of eligible) {
      const snapshot = (await this.evaluationService
        .getEvaluationSnapshot(p.userId, p.level)
        .catch(() => null)) as { totalScoreCurrent?: number } | null;
      result.push({
        userId: p.userId,
        score: Number(snapshot?.totalScoreCurrent ?? 0),
        level: p.level,
      });
    }
    return result;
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
    // Live-fallback (2026-06-18): user CHƯA có snapshot rank_history (vừa có
    // điểm SAU lần cron :05 gần nhất → cold-start, trễ tới ~1h). Thay vì throw
    // 404 (→ profile.service `.catch(()=>null)` → FE hiện điểm 0 + leaderboard
    // rỗng dù điểm thật đã có), tính rank TRỰC TIẾP từ user_evaluation_summaries
    // để trả điểm + vị trí thật NGAY. deltaRank/snapshotAt = null (chưa có lịch sử).
    if (!latest) {
      return this.computeLiveRankInfo(userId);
    }

    // Top-3 podium với điểm LIVE, đã sort theo điểm live (bug 2026-06-21 follow-up):
    // nếu user nằm trong top-3, podium phải hiện điểm live (= Home/own-row) VÀ đúng
    // thứ tự. Việc CHỌN ra top-3 vẫn theo snapshot (định kỳ).
    const topRankers = await this.getTopRankers(3, latest.cefrLevel, latest.createdAt);

    // 2026-06-14: name + avatar của chính user (hàng "vị trí của bạn"). + 2026-06-21:
    // điểm own-row LIVE = `getEvaluationSnapshot(userId, level).totalScoreCurrent`
    // (= ĐÚNG hàm Home → Process khớp Home TỨC THÌ), thay `latest.score` snapshot —
    // triệu chứng: vừa học xong điểm Home tăng nhưng leaderboard đứng yên tới cron
    // `snapshotDailyRank` kế (lag ~1h), refetch/đổi màn cũng trả snapshot.
    const selfProfile = await this.profileRepo.findOne({
      where: { userId },
      select: ['userId', 'name', 'level'],
    });
    const selfAvatar = (await this.resolveAvatarMap([userId])).get(userId) ?? null;
    let selfScore = latest.score ?? 0;
    if (selfProfile?.level) {
      const liveSnapshot = (await this.evaluationService
        .getEvaluationSnapshot(userId, selfProfile.level)
        .catch(() => null)) as { totalScoreCurrent?: number } | null;
      if (liveSnapshot && liveSnapshot.totalScoreCurrent != null) {
        selfScore = Math.round(Number(liveSnapshot.totalScoreCurrent));
      }
    }

    // Position: nếu user nằm trong top-3 (đã sort theo điểm LIVE) → lấy vị trí đó để
    // own-row KHỚP podium; nếu không → giữ vị trí snapshot (xếp hạng định kỳ). User
    // ngoài top-3 (đa số) KHÔNG đổi: position = latest.rankPosition như cũ.
    const selfInTop = topRankers.find((t) => t.userId === userId);
    const position = selfInTop ? selfInTop.position : latest.rankPosition;

    // deltaRank so với snapshot 7 ngày trước, đo theo vị trí (live) hiện tại.
    const sevenDaysAgo = moment.utc(latest.createdAt).subtract(7, 'days').toDate();
    const prev = await this.rankRepo
      .createQueryBuilder('r')
      .where('r.userId = :userId', { userId })
      .andWhere('r.createdAt <= :ts', { ts: sevenDaysAgo })
      .orderBy('r.createdAt', 'DESC')
      .getOne();
    const deltaRank = prev && prev.rankPosition ? prev.rankPosition - position : null;

    const percentile =
      latest.totalUsers > 0
        ? Math.max(0, Math.min(1, 1 - (position - 1) / latest.totalUsers))
        : 0;

    // Mốc kế = điểm LIVE của hạng ngay trên. Trong top-3 lấy từ podium đã sort;
    // ngoài top-3 lấy snapshot của user liền trên (như cũ).
    let nextMilestoneScore: number | null = null;
    if (selfInTop) {
      const above = topRankers.find((t) => t.position === position - 1);
      nextMilestoneScore = above ? above.score : null;
    } else {
      const next = await this.rankRepo.findOne({
        where: {
          cefrLevel: latest.cefrLevel,
          createdAt: latest.createdAt,
          rankPosition: latest.rankPosition - 1,
        },
        order: { createdAt: 'DESC' },
      });
      nextMilestoneScore = next?.score ?? null;
    }

    return {
      userId,
      name: selfProfile?.name ?? null,
      avatar: selfAvatar,
      cefrLevel: latest.cefrLevel,
      position,
      totalUsers: latest.totalUsers,
      score: selfScore,
      deltaRank,
      percentile,
      nextMilestoneScore,
      snapshotAt: latest.createdAt,
      topRankers,
    };
  }

  /**
   * Live rank (2026-06-18) khi user CHƯA có snapshot rank_history (cold-start).
   * Tính TRỰC TIẾP qua `computeCurrentScores(level)` — CÙNG quy tắc level
   * (`profile.level`, 2026-06-19) + điểm per-level + sort (score desc, userId
   * tiebreak) với cron snapshot. Trả ĐÚNG shape như nhánh snapshot (FE-impact=0);
   * `deltaRank`/`snapshotAt`=null vì chưa có lịch sử để so.
   * 2026-06-19: SCOPE theo `profile.level` của user → cold-start (Case 3 new-user)
   * chỉ tính per-level cho NHÓM cùng level, KHÔNG cho toàn bộ user.
   */
  private async computeLiveRankInfo(userId: string) {
    const meProfile = await this.profileRepo.findOne({
      where: { userId },
      select: ['userId', 'level'],
    });
    if (!meProfile?.level) {
      // Không có profile/level hợp lệ → thực sự không xếp hạng được.
      throw new NotFoundException('Rank not found');
    }

    const scores = await this.computeCurrentScores(meProfile.level);
    const me = scores.find((s) => s.userId === userId);
    if (!me) {
      throw new NotFoundException('Rank not found');
    }

    // `scores` đã được computeCurrentScores(level) lọc về cùng level rồi.
    const pool = [...scores].sort((a, b) =>
      b.score !== a.score ? b.score - a.score : a.userId.localeCompare(b.userId),
    );
    const totalUsers = pool.length;
    const position = pool.findIndex((s) => s.userId === userId) + 1;

    const percentile =
      totalUsers > 0 ? Math.max(0, Math.min(1, 1 - (position - 1) / totalUsers)) : 0;
    const nextMilestoneScore = position > 1 ? pool[position - 2].score : null;

    const topPool = pool.slice(0, 3);
    const topIds = topPool.map((s) => s.userId);
    const namedProfiles = topIds.length
      ? await this.profileRepo.find({
          where: { userId: In(topIds) },
          select: ['userId', 'name'],
        })
      : [];
    const nameMap = new Map(namedProfiles.map((p) => [p.userId, p.name]));
    const avatarMap = await this.resolveAvatarMap([...new Set([...topIds, userId])]);

    const topRankers = topPool.map((s, idx) => ({
      userId: s.userId,
      name: nameMap.get(s.userId) ?? null,
      avatar: avatarMap.get(s.userId) ?? null,
      cefrLevel: me.level,
      position: idx + 1,
      totalUsers,
      score: s.score,
      snapshotAt: null,
    }));

    const selfProfile = await this.profileRepo.findOne({
      where: { userId },
      select: ['userId', 'name'],
    });

    return {
      userId,
      name: selfProfile?.name ?? null,
      avatar: avatarMap.get(userId) ?? null,
      cefrLevel: me.level,
      position,
      totalUsers,
      score: me.score,
      deltaRank: null,
      percentile,
      nextMilestoneScore,
      snapshotAt: null,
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

    // Bug 2026-06-21 (follow-up — user trong top-3): điểm trên podium cũng phải
    // LIVE (= Home / điểm own-row), KHÔNG phải snapshot — nếu không, user vừa học
    // xong sẽ thấy điểm own-row (live) ≠ điểm podium (snapshot) của chính mình. Tính
    // live cho ≤3 user (rẻ) rồi SORT theo điểm live + đánh lại vị trí 1..N (podium
    // đúng thứ tự). Việc CHỌN RA top-3 vẫn theo snapshot (xếp hạng định kỳ — không
    // tính live toàn level-group). `position` của getRankInfo cũng lấy theo đây khi
    // user nằm trong top-3 → own-row khớp podium.
    const withLive = await Promise.all(
      rows.map(async (r) => {
        const live = (await this.evaluationService
          .getEvaluationSnapshot(r.userId, cefrLevel as Level)
          .catch(() => null)) as { totalScoreCurrent?: number } | null;
        const score =
          live && live.totalScoreCurrent != null
            ? Math.round(Number(live.totalScoreCurrent))
            : r.score ?? 0;
        return {
          userId: r.userId,
          name: nameMap.get(r.userId) ?? null,
          avatar: avatarMap.get(r.userId) ?? null,
          cefrLevel: r.cefrLevel,
          totalUsers: r.totalUsers,
          score,
          snapshotAt: r.createdAt,
        };
      }),
    );
    withLive.sort((a, b) => b.score - a.score);
    return withLive.map((t, i) => ({ ...t, position: i + 1 }));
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
