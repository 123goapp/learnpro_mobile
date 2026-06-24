/**
 * 2026-06-22 — Bug [đạt 90 điểm TỔNG lần đầu thưởng SAI coin: +80 thay vì +20] + [milestone gift FE lỗi].
 *
 * Milestone cũ trigger theo điểm PHÁT ÂM (dimension) `pronunciation > 80` → +80. Thiết kế đúng
 * (user chốt): đạt điểm TỔNG (`overallScore` Home) >= 90 lần đầu → +20.
 *
 * Fix: trigger `overallScore >= 90` + cờ one-time `isTotalScoreMilestoneRewarded` + grant ĐÚNG
 * source `PRONUNCIATION_MILESTONE_80` (amount 80→20). ⚠️ Phải dùng `pronunciation_milestone_80`
 * (KHÔNG phải `score_milestone_90` của f849ffc) vì FE màn "nhận coin" check/poll ĐÚNG source này
 * (LearningViewModel.loadCoinHistoryForPronMilestone + receive(.pronunciationMilestone), threshold
 * total≥90, reward 20) → grant đúng source = gift hiện đúng, hết lỗi mismatch.
 *
 * Source-lock (grant trong updateOverallUserSummary DB-heavy → scan source).
 */
import * as fs from 'fs';
import * as path from 'path';

const EVAL_SRC = fs.readFileSync(path.join(__dirname, 'evaluation.service.ts'), 'utf8');
const COIN_SRC = fs.readFileSync(
  path.join(__dirname, '../../coin/services/coin.service.ts'),
  'utf8',
);

describe('Score milestone — đạt điểm TỔNG >= 90 lần đầu → +20 (Bug 2026-06-22)', () => {
  it('coin.service: PRONUNCIATION_MILESTONE_80 = 20 coin (đổi từ 80 — FE poll đúng source này)', () => {
    expect(COIN_SRC).toContain('[CoinTransactionSource.PRONUNCIATION_MILESTONE_80]: 20');
    expect(COIN_SRC).not.toContain('[CoinTransactionSource.PRONUNCIATION_MILESTONE_80]: 80');
  });

  // 2026-06-24: trigger ĐỔI từ `overallScore` GLOBAL → `perLevelTotal` (= điểm Home per-level THẬT,
  // getEvaluationSnapshot.totalScoreCurrent). Bug PROD: global normalize-over-present-dims thổi phồng
  // khi mới vài skill cao → fire khi Home <90 → user thấy <90 mà có coin (4470d783: global 87 < 90).
  it('grant: trigger perLevelTotal (điểm Home per-level) >= 90, KHÔNG overallScore GLOBAL', () => {
    expect(EVAL_SRC).toContain('!rewardUser.isTotalScoreMilestoneRewarded');
    expect(EVAL_SRC).toContain('perLevelTotal >= 90');
    expect(EVAL_SRC).not.toContain('overallScore >= 90');
    expect(EVAL_SRC).toContain('CoinTransactionSource.PRONUNCIATION_MILESTONE_80');
    expect(EVAL_SRC).toContain('isTotalScoreMilestoneRewarded: true');
  });

  it('KHÔNG còn grant CoinTransactionSource.SCORE_MILESTONE_90 trong evaluation.service (FE không poll source đó)', () => {
    expect(EVAL_SRC).not.toContain('CoinTransactionSource.SCORE_MILESTONE_90');
  });

  it('KHÔNG còn grant milestone theo phát-âm>80 (pronunciation > 80) trong evaluation.service', () => {
    expect(EVAL_SRC).not.toContain('pronunciation > 80');
  });
});
