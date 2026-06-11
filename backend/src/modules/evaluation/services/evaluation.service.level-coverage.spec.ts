/**
 * Regression lock (2026-06-10) — Home Vocab/Grammar = ĐỘ PHỦ toàn Level.
 *
 * User chốt: Vocabulary = (distinct word_id đúng)/(tổng learning_word của Level)×100;
 * Grammar Tab1 = (distinct (lesson_id,blank_index) đúng)/(tổng blank steps của Level)×100.
 * Level = profiles.current_level ?? level. Định danh item lấy từ
 * evaluation_histories.evaluation_result (agent ghi word_id / lesson_id+blank_index).
 *
 * CHỈ áp cho HOME (updateOverallUserSummary). Per-lesson (updateLessonSummary) GIỮ
 * computeLearningMetricsByHistory (độ chính xác per-lesson).
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'evaluation.service.ts'), 'utf8');

describe('computeLearningMetricsByLevel — Home coverage theo Level', () => {
  it('có method computeLearningMetricsByLevel', () => {
    expect(SVC).toContain('private async computeLearningMetricsByLevel(');
  });

  it('lấy Level = current_level ?? level từ profiles', () => {
    expect(SVC).toContain('COALESCE(current_level, level)');
    expect(SVC).toContain('FROM profiles WHERE user_id = $1');
  });

  it('tổng = learning_word + steps(blank) theo lv.name', () => {
    expect(SVC).toContain('FROM learning_word w');
    expect(SVC).toContain("s.type = 'blank'");
    expect(SVC).toContain('lv.name = $1');
  });

  it('tử số vocab = distinct word_id đúng', () => {
    expect(SVC).toContain("evaluation_result->>'word_id'");
    expect(SVC).toContain("(eh.evaluation_result->>'correct') = 'true'");
  });

  it('tử số grammar = distinct (lesson_id, blank_index)', () => {
    expect(SVC).toContain("evaluation_result->>'lesson_id'");
    expect(SVC).toContain("evaluation_result->>'blank_index'");
  });

  it('chia tỉ lệ + clamp 100', () => {
    expect(SVC).toContain('Math.min(100, Math.round((correctWords / totalWords) * 100))');
    expect(SVC).toContain('Math.min(100, Math.round((correctBlanks / totalBlanks) * 100))');
  });

  it('Home dùng By Level; per-lesson VẪN dùng By History', () => {
    expect(SVC).toContain('this.computeLearningMetricsByLevel(userId)');
    expect(SVC).toContain('this.computeLearningMetricsByHistory(userId, lessonId)');
  });
});
