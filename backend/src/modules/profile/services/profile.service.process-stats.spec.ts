/**
 * Regression lock (2026-06-11) — Bug 1 [Process] stats.
 *
 * - Time: user.time lưu GIÂY → stat phải chia 3600 ra GIỜ (trước hiện thẳng giây dưới 'h').
 * - finishedLessons: tổng hoàn thành 3 nguồn STANDALONE (LearnPath lesson + Speak SPEAK +
 *   RolePlay ROLEPLAY), tránh trùng embedded — KHÔNG còn đếm lesson_history_summary (=0).
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'profile.service.ts'), 'utf8');

describe('ProfileService — Process stats (Bug 1)', () => {
  it('time đổi giây → giờ (chia 3600)', () => {
    expect(SVC).toContain('Number(profile.time ?? 0) / 3600');
  });

  it('finishedLessons dùng countFinishedLessons, KHÔNG đếm lesson_history_summary', () => {
    expect(SVC).toContain('this.countFinishedLessons(userId)');
    expect(SVC).not.toContain(
      "lessonHistorySummaryRepository.count({ where: { userId, completionStatus: true } })",
    );
  });

  it('countFinishedLessons gộp 3 nguồn standalone theo typeLearning', () => {
    expect(SVC).toContain('private async countFinishedLessons(');
    expect(SVC).toContain('FROM user_progress_history');
    expect(SVC).toContain("s.\"typeLearning\" = 'SPEAK'");
    expect(SVC).toContain("r.\"typeLearning\" = 'ROLEPLAY'");
    expect(SVC).toContain('r.learnpath ?? 0');
  });
});
