/**
 * 2026-06-22 — Bug [đạt 90 điểm TỔNG lần đầu thưởng SAI coin: +80 thay vì +20].
 *
 * Milestone cũ trong `updateOverallUserSummary` trigger theo điểm PHÁT ÂM (dimension)
 * `pronunciation > 80` → source `PRONUNCIATION_MILESTONE_80` = +80 coin. Thiết kế đúng
 * (user chốt): đạt điểm TỔNG (`overallScore` Home) >= 90 lần đầu → +20 coin.
 *
 * Fix: trigger `overallScore >= 90` + source MỚI `SCORE_MILESTONE_90` (=20) + cờ one-time
 * `isTotalScoreMilestoneRewarded`. GIỮ source/cờ pronunciation cũ cho data lịch sử (additive §1.2).
 *
 * Source-lock (grant nằm trong updateOverallUserSummary DB-heavy → scan source, như các
 * spec evaluation khác). FAIL trên code cũ (overallScore>=90 / SCORE_MILESTONE_90 chưa có),
 * PASS sau fix.
 */
import * as fs from 'fs';
import * as path from 'path';

const EVAL_SRC = fs.readFileSync(path.join(__dirname, 'evaluation.service.ts'), 'utf8');
const COIN_SRC = fs.readFileSync(
  path.join(__dirname, '../../coin/services/coin.service.ts'),
  'utf8',
);

describe('Score milestone — đạt điểm TỔNG >= 90 lần đầu → +20 (Bug 2026-06-22)', () => {
  it('coin.service: SCORE_MILESTONE_90 thưởng 20 coin', () => {
    expect(COIN_SRC).toContain('[CoinTransactionSource.SCORE_MILESTONE_90]: 20');
  });

  it('grant: trigger overallScore>=90 + source SCORE_MILESTONE_90 + cờ isTotalScoreMilestoneRewarded', () => {
    expect(EVAL_SRC).toContain('!rewardUser.isTotalScoreMilestoneRewarded');
    expect(EVAL_SRC).toContain('overallScore >= 90');
    expect(EVAL_SRC).toContain('CoinTransactionSource.SCORE_MILESTONE_90');
    expect(EVAL_SRC).toContain('isTotalScoreMilestoneRewarded: true');
  });

  it('KHÔNG còn grant milestone CŨ phát-âm>80 (+80 PRONUNCIATION_MILESTONE_80) trong evaluation.service', () => {
    expect(EVAL_SRC).not.toContain('CoinTransactionSource.PRONUNCIATION_MILESTONE_80');
  });
});
