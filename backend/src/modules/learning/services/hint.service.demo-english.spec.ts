/**
 * Regression lock (2026-06-11) — Bug 3 [Demo Learning] hint format.
 *
 * FE (LearningTrialViewModel) tự dịch hintText sang nativeLanguage cho DÒNG DƯỚI.
 * Nên hintDemo phải trả 1 CÂU GỢI Ý TIẾNG ANH (dòng trên) — KHÔNG dùng
 * buildSuggestPrompt (sinh hướng dẫn bằng tiếng mẹ đẻ "Bắt đầu bằng cụm từ...").
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'hint.service.ts'), 'utf8');

describe('HintLearningService — demo hint English (Bug 3)', () => {
  it('hintDemo dùng prompt gợi ý TIẾNG ANH, KHÔNG dùng buildSuggestPrompt', () => {
    // body của hintDemo = từ 'async hintDemo(' tới hết method (trước comment của helper)
    const start = SVC.indexOf('async hintDemo(');
    const fn = SVC.slice(start, SVC.indexOf('/** Gợi ý 1 câu', start));
    expect(fn).toContain('this.buildEnglishAnswerHintPrompt(aiMessage)');
    expect(fn).not.toContain('buildSuggestPrompt');
  });

  it('prompt yêu cầu CHỈ ra câu tiếng Anh (không dịch, không hướng dẫn)', () => {
    expect(SVC).toContain('private buildEnglishAnswerHintPrompt(');
    expect(SVC).toContain('suggested English sentence');
    expect(SVC).toContain('no translation');
  });

  it('hintLearning (LearnPath) GIỮ buildSuggestPrompt (không đụng)', () => {
    expect(SVC).toContain('this.buildSuggestPrompt(lastMessageAI.text)');
  });
});
