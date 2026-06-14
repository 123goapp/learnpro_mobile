/**
 * Regression (2026-06-14 audit):
 *  - Mục +: headline màn Kết quả Speak = TB 4 THẺ (fluency/pronunciation/prosody/
 *    completeness), KHÔNG dùng avg(finalScore) (≈ chỉ phát âm).
 *  - Mục 1: getLearningResult + getSpeakResult chốt snapshot tổng Home khi xem
 *    Kết quả (ranh giới phiên → delta đúng).
 *  - Mục 2: updateLessonSummary lấy PA TB cả buổi (extractPaAvgFromRows).
 */
import * as fs from 'fs';
import * as path from 'path';

describe('Audit fixes — Speak headline + snapshot + session-avg (regression)', () => {
  const LESSONS = fs.readFileSync(path.join(__dirname, 'lessons.service.ts'), 'utf8');
  const EVAL = fs.readFileSync(
    path.join(__dirname, '..', '..', 'evaluation', 'services', 'evaluation.service.ts'),
    'utf8',
  );

  function fn(src: string, header: string, len = 2000): string {
    const i = src.indexOf(header);
    expect(i).toBeGreaterThan(0);
    return src.slice(i, i + len);
  }

  it('Mục + : Speak averageScore = TB 4 thẻ (không avg finalScore)', () => {
    const r = fn(LESSONS, 'async getSpeakResult(', 3500);
    expect(r).toMatch(
      /averageScore\s*=\s*this\.avg\(\s*\[\s*averageFluency,\s*averageAccuracy,\s*averageProsody,\s*averageComScore\s*\]/,
    );
    // không còn dùng avg(finalScore) cho headline
    expect(r).not.toMatch(/averageScore\s*=\s*this\.avgBy\(currentHistories,\s*\(h\)\s*=>\s*h\.finalScore\)/);
  });

  it('Mục 1 : các result endpoint chốt snapshot tổng Home (gọi TRỰC TIẾP, không event)', () => {
    // Speak: re-summarize (Mục 2) + snapshot (Mục 1) trực tiếp.
    const speak = fn(LESSONS, 'async getSpeakResult(');
    expect(speak).toContain('this.evaluationService.refreshLessonSummary(userId, lessonBundleId)');
    expect(speak).toContain('this.evaluationService.snapshotHomeTotal(userId)');
    // Learning (route = stream): snapshot trong getLearningResultStream.
    expect(fn(LESSONS, 'async getLearningResultStream(')).toContain(
      'this.evaluationService.snapshotHomeTotal(userId)',
    );
    // RolePlay (LearnPath Tab 3): refresh + snapshot trực tiếp.
    expect(fn(LESSONS, 'async getRoleplayResult(')).toContain(
      'this.evaluationService.snapshotHomeTotal(userId)',
    );
  });

  it('Mục 2 : updateLessonSummary lấy PA TB cả buổi (extractPaAvgFromRows)', () => {
    const r = fn(EVAL, 'private async updateLessonSummary(', 4000);
    expect(r).toContain('extractPaAvgFromRows');
    expect(r).toMatch(/speakPa\s*=\s*extractPaAvgFromRows\(/);
    // không còn lấy 1 row mới nhất cho PA
    expect(r).not.toContain('extractPaAvg(speak)');
  });

  it('Bug 2026-06-14 : LearnPath Tab 3 result xoá cache learning → Home/Tab3 "Done" LIỀN', () => {
    // agent ghi history_roleplay_livekit cs=true TRỰC TIẾP → cache learning:list stale →
    // Home không Done tới khi vào lại roleplay 2 lần. 2 choke-point màn Kết quả phải
    // invalidateLearning để Home phản ánh ngay.
    expect(fn(LESSONS, 'async getRoleplayResult(')).toContain(
      'this.cacheInvalidation.invalidateLearning(userId)',
    );
    expect(fn(LESSONS, 'async getOverallResult(', 3000)).toContain(
      'this.cacheInvalidation.invalidateLearning(userId)',
    );
  });
});
