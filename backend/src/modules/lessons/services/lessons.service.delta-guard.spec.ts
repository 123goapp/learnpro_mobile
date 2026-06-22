/**
 * 2026-06-22 — Bug [delta = full score ở lesson học LẦN ĐẦU, rõ ở lesson 4,5].
 *
 * Bước vocab/grammar có `final_score=NULL` (không điểm phát âm) → nằm 1 cluster thời gian RIÊNG (cách
 * phase speak >10') → `splitLatestSessions` coi cluster null đó là "previous session". `hasPrevious`
 * cũ chỉ check `previousHistories.length > 0` → true; nhưng previousAvg = 0 (toàn null) → delta =
 * current − 0 = FULL score (sai: lần đầu KHÔNG được có delta). Lesson 1-3 (0 null) → 1 session → đúng.
 * Verify DB user 747fb6e9 lesson 4 LEARNING: session0=8 null(avg 0), session1=9 scored(avg 87).
 *
 * Fix: delta CHỈ tính khi previous CÓ điểm THẬT (>0) — getOverallResult + buildLearningResult (2 builder
 * xử lý LEARNING null-vocab). SPEAK/ROLEPLAY không có null-vocab nên không dính.
 *
 * Source-lock (delta trong builder DB-heavy → scan source, như các spec lessons khác).
 */
import * as fs from 'fs';
import * as path from 'path';

const SRC = fs.readFileSync(path.join(__dirname, 'lessons.service.ts'), 'utf8');

describe('lessons.service — delta guard "previous phải có điểm thật" (Bug 2026-06-22)', () => {
  it('getOverallResult: hasPrevious yêu cầu previousAverageTabScore > 0', () => {
    expect(SRC).toContain('previousHistories.length > 0 && previousAverageTabScore > 0');
  });

  it('buildLearningResult: deltaAverageScore null khi previousAverageScore <= 0', () => {
    expect(SRC).toContain('previousAverageScore !== null && previousAverageScore > 0');
  });

  it('KHÔNG còn gate delta CŨ (chỉ !== null, không kiểm > 0) ở buildLearningResult', () => {
    expect(SRC).not.toContain(
      'deltaAverageScore: previousAverageScore !== null ? averageScore - previousAverageScore : null',
    );
  });
});
