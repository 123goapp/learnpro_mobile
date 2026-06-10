/**
 * Regression lock (2026-06-10) — Home skill = 0 sau khi học xong LearnPath Tab1.
 *
 * Bug: `computeLearningMetricsByHistory` tính vocab/grammar (2 dimension DUY NHẤT
 * mà PRD §7 bảng 66 cho Tab1 feed) bằng `countCorrect` trên
 * `user_progress_learning_lesson_history` qua `isCorrect=true` + join
 * `Step s.id = h.step`. Nhưng agent KHÔNG ghi `isCorrect` (NULL) và `h.step` là
 * SỐ ĐẾM chứ không phải step-FK → countCorrect luôn = 0 → vocab/grammar = 0 →
 * Overall = 0.
 *
 * Fix (B1, backend-only): đọc từ `evaluation_histories.evaluation_result.correct`
 * (agent ĐÃ ghi qua record_attempt, step_type vocabulary|blank). Chốt với user:
 *   - vocab_accuracy = correct/total (mọi lần đúng, KHÔNG cần first-try)
 *   - grammar_tab1_score = CHỈ dựa fill_blank (step_type=blank); own-example = 0
 *
 * Source-scan lock (cùng convention scoring-ema.spec) để future refactor không
 * lặng lẽ quay về path isCorrect/countCorrect hỏng.
 */
import * as fs from 'fs';
import * as path from 'path';

const SERVICE = path.join(__dirname, 'evaluation.service.ts');

function extractFn(src: string, name: string): string {
  const start = src.indexOf(`private async ${name}(`);
  if (start === -1) throw new Error(`fn ${name} not found`);
  // walk braces from first '{' after signature
  const braceStart = src.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated fn ${name}`);
}

describe('computeLearningMetricsByHistory — Tab1 vocab/grammar source (PRD §7)', () => {
  const src = fs.readFileSync(SERVICE, 'utf8');
  const fn = extractFn(src, 'computeLearningMetricsByHistory');

  it('đọc từ evaluation_histories (EvaluationHistory repo), KHÔNG dùng lesson-history', () => {
    expect(fn).toContain('getRepository(EvaluationHistory)');
  });

  it('lọc theo evaluation_result.correct (nguồn record_attempt)', () => {
    expect(fn).toContain("evaluation_result ->> 'correct'");
    expect(fn).toContain("FILTER (WHERE h.evaluation_result ->> 'correct' = 'true')");
  });

  it('KHÔNG còn path hỏng isCorrect / countCorrect / step-FK', () => {
    expect(fn).not.toContain('isCorrect = :isCorrect');
    expect(fn).not.toContain('s.id = h.step');
    expect(fn).not.toContain('UserType.AI');
  });

  it('vocab + blank đều query theo stepType (vocab_accuracy = correct/total)', () => {
    expect(fn).toContain('LearningStepTypeEnum.VOCABULARY');
    expect(fn).toContain('LearningStepTypeEnum.BLANK');
    expect(fn).toContain('EvaluationTypeEnum.LEARNING');
  });

  it('grammar = CHỈ fill_blank; own-example = 0 (chốt B1)', () => {
    expect(fn).toContain('const grammarTab1Score = fillBlankScore');
    expect(fn).toContain('const ownExampleScore = 0');
  });
});
