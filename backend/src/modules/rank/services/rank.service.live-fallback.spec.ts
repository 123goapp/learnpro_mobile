/**
 * 2026-06-18 — Bug [Process/Leaderboard] điểm 0 + leaderboard RỖNG cho user vừa
 * có điểm SAU lần cron `:05` gần nhất (cold-start, chưa có row rank_history).
 * Fix: live-fallback — khi không có snapshot, tính rank TRỰC TIẾP thay vì 404.
 *
 * 2026-06-19 — 3 bug màn Process xếp hạng:
 *  - Case 1 LEVEL sai: group theo `profile.level` (level THẬT) KHÔNG `mappedLevel`.
 *  - Case 2 SCORE sai: điểm = PER-LEVEL `getEvaluationSnapshot(userId, level)
 *    .totalScoreCurrent` = ĐÚNG điểm Home (hết lệch Home 49 vs Process 51).
 *  - Case 3 new-user RỖNG: group profile.level + cold-start scope theo level-group
 *    → new user (chưa điểm) vẫn vào nhóm level thật, thấy user cùng level.
 */
import { NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { RankService } from './rank.service';

function buildService(opts: {
  snapshot: any;
  levelProfiles: Array<{ userId: string; level: number }>;
  // điểm PER-LEVEL theo userId (= getEvaluationSnapshot(userId, level).totalScoreCurrent)
  scores: Record<string, number>;
  names?: Record<string, string>;
}) {
  const rankRepo: any = { findOne: jest.fn().mockResolvedValue(opts.snapshot) };
  const userEvalRepo: any = { find: jest.fn().mockResolvedValue([]) };
  const profileRepo: any = {
    // computeCurrentScores gọi find KHÔNG where (lấy level); computeLiveRankInfo
    // gọi find CÓ where (lấy name của topRankers).
    find: jest.fn().mockImplementation((q: any) =>
      q?.where
        ? Promise.resolve(
            Object.entries(opts.names ?? {}).map(([userId, name]) => ({ userId, name })),
          )
        : Promise.resolve(opts.levelProfiles),
    ),
    // computeLiveRankInfo: findOne lấy profile.level của user (+ name).
    findOne: jest.fn().mockImplementation((q: any) => {
      const userId = q.where.userId;
      const prof = opts.levelProfiles.find((p) => p.userId === userId);
      return Promise.resolve({ userId, level: prof?.level, name: opts.names?.[userId] ?? null });
    }),
  };
  const userRepo: any = { find: jest.fn().mockResolvedValue([]) };
  const cacheInvalidation: any = { invalidateProgressEvaluation: jest.fn() };
  // Điểm PER-LEVEL = ĐÚNG hàm Home dùng (reuse, không lệch).
  const evaluationService: any = {
    getEvaluationSnapshot: jest.fn().mockImplementation((userId: string) =>
      Promise.resolve({ totalScoreCurrent: opts.scores[userId] ?? 0 }),
    ),
  };
  return new RankService(
    rankRepo,
    userEvalRepo,
    profileRepo,
    userRepo,
    cacheInvalidation,
    evaluationService,
  );
}

describe('RankService — live-fallback + group theo profile.level + điểm per-level', () => {
  it('Case 1+2: group theo profile.level (A1) + điểm per-level (= Home), KHÔNG mappedLevel/global', async () => {
    const svc = buildService({
      snapshot: null,
      // u-target ở profile.level=1 (A1) — KỂ CẢ nếu mappedLevel suy ra A2/B1.
      levelProfiles: [
        { userId: 'u-target', level: 1 },
        { userId: 'u-top', level: 1 },
        { userId: 'u-other', level: 3 },
      ],
      // điểm per-level (= Home) — u-target 49 (KHÔNG phải global 51).
      scores: { 'u-target': 49, 'u-top': 80, 'u-other': 90 },
      names: { 'u-target': 'SwiftBee', 'u-top': 'TopA1' },
    });

    const res: any = await svc.getRankInfo('u-target');
    expect(res.score).toBe(49); // per-level = Home (KHÔNG 51 global/snapshot)
    expect(res.cefrLevel).toBe(1); // profile.level A1 (KHÔNG A2/B1 mapped)
    expect(res.position).toBe(2); // sau u-top (80)
    expect(res.totalUsers).toBe(2); // pool A1 (u-other level 3 không tính)
    expect(res.deltaRank).toBeNull();
    expect(res.topRankers).toHaveLength(2);
    expect(res.topRankers[0].userId).toBe('u-top');
    expect(res.topRankers[0].score).toBe(80);
  });

  it('Case 3: new user (chưa có điểm, score 0) vẫn vào nhóm profile.level + thấy user cùng level', async () => {
    const svc = buildService({
      snapshot: null,
      levelProfiles: [
        { userId: 'newbie', level: 1 }, // vừa survey, chưa học
        { userId: 'u-a1', level: 1 },
      ],
      scores: { 'u-a1': 60 }, // newbie không có điểm → 0
      names: { 'u-a1': 'ExistingA1' },
    });

    const res: any = await svc.getRankInfo('newbie');
    expect(res.cefrLevel).toBe(1);
    expect(res.score).toBe(0);
    expect(res.totalUsers).toBe(2); // thấy CẢ user A1 khác (không rỗng)
    expect(res.topRankers.map((t: any) => t.userId)).toContain('u-a1');
  });

  it('throw NotFound khi user không có profile/level', async () => {
    const svc = buildService({
      snapshot: null,
      levelProfiles: [{ userId: 'someone', level: 1 }],
      scores: {},
    });
    await expect(svc.getRankInfo('ghost')).rejects.toBeInstanceOf(NotFoundException);
  });
});

const SVC = fs.readFileSync(path.join(__dirname, 'rank.service.ts'), 'utf8');
const FREETALK_MODULE = fs.readFileSync(
  path.join(__dirname, '..', '..', 'freetalk', 'freetalk.module.ts'),
  'utf8',
);
const APP_MODULE = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'app.module.ts'), 'utf8');

describe('RankService — source-lock', () => {
  it('getRankInfo dùng live-fallback (KHÔNG throw) khi thiếu snapshot', () => {
    expect(SVC).toContain('return this.computeLiveRankInfo(userId);');
    expect(SVC).toContain('private async computeLiveRankInfo(');
    expect(SVC).toMatch(/deltaRank:\s*null/);
  });

  it('2026-06-19: group theo profile.level + điểm per-level (getEvaluationSnapshot), KHÔNG mappedLevel/global', () => {
    expect(SVC).toContain('getEvaluationSnapshot');
    expect(SVC).toContain('totalScoreCurrent');
    // KHÔNG còn group theo mappedLevel-suy-ra
    expect(SVC).not.toContain('summary?.mappedLevel ?? profile.level');
    // cold-start scope theo level của user
    expect(SVC).toContain('computeCurrentScores(meProfile.level)');
  });

  it('ScheduleModule.forRoot() CHỈ ở app.module; freetalk.module đã gỡ import @nestjs/schedule', () => {
    expect(APP_MODULE).toContain('ScheduleModule.forRoot()');
    expect(FREETALK_MODULE).not.toContain("from '@nestjs/schedule'");
  });
});
