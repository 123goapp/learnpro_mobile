/**
 * 2026-06-19 — Bug [điểm Item lesson Home TOÀN 89].
 *
 * `evaluation_histories.lesson_id` dùng 3 ID-SPACE khác nhau theo tab:
 * LEARNING=learningLessonId, SPEAK=speakId, ROLEPLAY=roleplayId — KHÔNG phải
 * bundle id. `getOverallScoreMap` cũ lọc `eh.lesson_id = ANY(bundleIds)` → CHỈ
 * LEARNING khớp (learningLessonId trùng bundle id ở lesson đầu) → overall = chỉ
 * điểm phát âm LEARNING (cluster ~88-89) → mọi lesson ~89.
 *
 * Fix: JOIN lesson_bundle, match eval theo ĐÚNG cột id từng tab (discriminate
 * bằng evaluation_type để KHÔNG đụng id-space chéo), gộp về bundle id → overall =
 * blend đủ Learning+Speak+RolePlay (khác nhau per-lesson, phản ánh thực).
 *
 * Source-lock (raw SQL nặng DI → scan source, như learning.service.uuid-cast.spec).
 */
import * as fs from 'fs';
import * as path from 'path';

const SRC = fs.readFileSync(path.join(__dirname, 'learning.service.ts'), 'utf8');

function overallScoreMapBody(): string {
  const start = SRC.indexOf('private async getOverallScoreMap');
  if (start < 0) {
    throw new Error('getOverallScoreMap not found in learning.service.ts');
  }
  const afterPrivate = SRC.indexOf('\n  private ', start + 10);
  const afterAsync = SRC.indexOf('\n  async ', start + 10);
  const ends = [afterPrivate, afterAsync].filter((i) => i > start);
  const end = ends.length ? Math.min(...ends) : start + 2500;
  return SRC.slice(start, end);
}

describe('getOverallScoreMap — id-space mapping (điểm lesson toàn 89)', () => {
  it('JOIN lesson_bundle + match eval theo cột id từng tab', () => {
    const body = overallScoreMapBody();
    expect(body).toContain('FROM "lesson_bundle" lb');
    expect(body).toContain('JOIN "evaluation_histories" eh');
    expect(body).toContain('lb."learningLessonId"');
    expect(body).toContain('lb."speakId"');
    expect(body).toContain('lb."roleplayId"');
  });

  it('discriminate bằng evaluation_type (không đụng id-space chéo) + gộp về bundle id', () => {
    const body = overallScoreMapBody();
    expect(body).toContain(
      'eh.evaluation_type = $3 AND eh.lesson_id = lb."learningLessonId"',
    );
    expect(body).toContain('GROUP BY lb."id"');
  });

  it('KHÔNG còn lọc mù `eh.lesson_id = ANY($2` (id-space mismatch cũ)', () => {
    const body = overallScoreMapBody();
    expect(body).not.toContain('eh.lesson_id = ANY($2');
  });
});
