/**
 * 2026-06-18 — Bug [Process/Leaderboard] điểm 0 + leaderboard RỖNG cho user vừa
 * có điểm SAU lần cron `:05` gần nhất (cold-start, chưa có row rank_history).
 *
 * Trước: getRankInfo throw NotFound → profile.service `.catch(()=>null)` → FE
 * `data.rank` nil → hiện điểm 0 + leaderboard rỗng dù điểm thật đã có trong
 * user_evaluation_summaries.
 *
 * Fix: live-fallback — khi không có snapshot, tính rank TRỰC TIẾP từ
 * computeCurrentScores() (điểm thật) thay vì 404.
 * + Cron double-fire: ScheduleModule.forRoot() chỉ ở app.module (gỡ khỏi
 *   freetalk.module) → @Cron không fire 2 lần (rank snapshot bị nhân đôi row).
 */
import { NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { RankService } from './rank.service';

function buildService(opts: {
  snapshot: any;
  levelProfiles: Array<{ userId: string; level: number }>;
  summaries: Array<{ userId: string; totalScore: number; mappedLevel: number | null }>;
  names?: Record<string, string>;
}) {
  const rankRepo: any = { findOne: jest.fn().mockResolvedValue(opts.snapshot) };
  const userEvalRepo: any = { find: jest.fn().mockResolvedValue(opts.summaries) };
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
    findOne: jest.fn().mockImplementation((q: any) =>
      Promise.resolve({ userId: q.where.userId, name: opts.names?.[q.where.userId] ?? null }),
    ),
  };
  const userRepo: any = { find: jest.fn().mockResolvedValue([]) };
  const cacheInvalidation: any = { invalidateProgressEvaluation: jest.fn() };
  return new RankService(rankRepo, userEvalRepo, profileRepo, userRepo, cacheInvalidation);
}

describe('RankService — live-fallback khi chưa có snapshot (cold-start)', () => {
  it('trả ĐIỂM THẬT + vị trí từ summary thay vì 404/0 khi thiếu rank_history', async () => {
    const svc = buildService({
      snapshot: null,
      levelProfiles: [
        { userId: 'u-target', level: 3 },
        { userId: 'u-top', level: 3 },
        { userId: 'u-l1', level: 1 },
      ],
      summaries: [
        { userId: 'u-target', totalScore: 53, mappedLevel: 3 },
        { userId: 'u-top', totalScore: 90, mappedLevel: 3 },
      ],
      names: { 'u-target': 'SharkZen', 'u-top': 'TopUser' },
    });

    const res: any = await svc.getRankInfo('u-target');
    expect(res.score).toBe(53); // KHÔNG phải 0
    expect(res.position).toBe(2); // sau u-top (90)
    expect(res.totalUsers).toBe(2); // pool level 3 (u-l1 ở level khác)
    expect(res.cefrLevel).toBe(3);
    expect(res.deltaRank).toBeNull(); // chưa có lịch sử để so
    expect(res.topRankers).toHaveLength(2);
    expect(res.topRankers[0].userId).toBe('u-top');
    expect(res.topRankers[0].score).toBe(90);
  });

  it('throw NotFound khi user không có profile/level (thực sự không xếp hạng được)', async () => {
    const svc = buildService({
      snapshot: null,
      levelProfiles: [{ userId: 'someone', level: 1 }],
      summaries: [],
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

describe('RankService — source-lock fallback + cron single-registration', () => {
  it('getRankInfo dùng live-fallback (KHÔNG throw) khi thiếu snapshot', () => {
    expect(SVC).toContain('return this.computeLiveRankInfo(userId);');
    expect(SVC).toContain('private async computeLiveRankInfo(');
    expect(SVC).toContain('await this.computeCurrentScores()');
    expect(SVC).toMatch(/deltaRank:\s*null/);
  });

  it('ScheduleModule.forRoot() CHỈ ở app.module; freetalk.module đã gỡ import @nestjs/schedule (chống cron double-fire)', () => {
    expect(APP_MODULE).toContain('ScheduleModule.forRoot()');
    // freetalk.module KHÔNG còn import scheduler → không thể gọi forRoot lần 2.
    // (Kiểm import thay vì literal forRoot() để không dính chuỗi trong comment.)
    expect(FREETALK_MODULE).not.toContain("from '@nestjs/schedule'");
  });
});
