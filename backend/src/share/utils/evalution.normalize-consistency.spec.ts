/**
 * Regression lock (2026-06-10) — chuẩn hoá trọng số NHẤT QUÁN khi thiếu nguồn.
 *
 * Trước: calculatePronunciationScore/FluencyScore KHÔNG đặt missingIfZero → nguồn
 * vắng (Standalone_Speak, đã gỡ cùng DEMO) bị tính = 0 trong mẫu số → Pron/Fluency
 * bị "dìm" (vd chỉ luyện Speak pron=80 → dimension ≈ 28). Grammar (tab1) + Comm
 * (prosody) cũng còn slot không missingIfZero.
 *
 * Fix: mọi nguồn nội bộ đều missingIfZero → nguồn =0 bị loại, trọng số chia lại
 * trên nguồn có data (PRD §6.2). Nhất quán với calculateOverallFromDimensions.
 */
import {
  calculatePronunciationScore,
  calculateFluencyScore,
  calculateGrammarScore,
  calculateCommunicationScore,
} from './evalution.utils';

describe('Chuẩn hoá trọng số khi thiếu nguồn — nhất quán (PRD §6.2)', () => {
  it('Pronunciation: chỉ có Speak → KHÔNG bị dìm bởi slot Standalone_Speak vắng', () => {
    const v = calculatePronunciationScore({ LP_Tab2_Speak: { pron_score: 80 } });
    expect(v).toBe(80); // trước fix ≈ 28 (80×0.35)
  });

  it('Pronunciation: Speak + RolePlay → trung bình theo trọng số chỉ 2 nguồn', () => {
    const v = calculatePronunciationScore({
      LP_Tab2_Speak: { pron_score: 80 },
      Standalone_RolePlay: { pa_avg: { pron_score: 60 } },
    });
    // (80×0.35 + 60×0.25) / (0.35+0.25) = 71.67
    expect(Math.round(v)).toBe(72);
  });

  it('Fluency: chỉ có Speak.fluency → bằng chính giá trị đó (không bị dìm)', () => {
    const v = calculateFluencyScore({ LP_Tab2_Speak: { fluency_score: 90 } });
    expect(v).toBe(90);
  });

  it('Grammar: chỉ có Tab1 → bằng chính giá trị Tab1', () => {
    const v = calculateGrammarScore({ LP_Tab1: { grammar_tab1_score: 75 } });
    expect(v).toBe(75);
  });

  it('Communication: chỉ có RolePlay.comm → không bị dìm bởi prosody vắng', () => {
    const v = calculateCommunicationScore({
      Standalone_RolePlay: { gpt_eval: { comm_score: 60 } },
    });
    expect(v).toBe(60);
  });

  it('Không có nguồn nào → 0', () => {
    expect(calculatePronunciationScore({})).toBe(0);
    expect(calculateFluencyScore({})).toBe(0);
    expect(calculateGrammarScore({})).toBe(0);
    expect(calculateCommunicationScore({})).toBe(0);
  });
});
