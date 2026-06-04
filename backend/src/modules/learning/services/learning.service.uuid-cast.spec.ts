/**
 * Regression test for the "LearnPath shows no data" bug.
 *
 * Symptom: GET /learning returns HTTP 200 but every lesson summary is
 * empty/zeroed → the iOS Home/LearnPath screen renders no progress.
 *
 * Root cause: the Bug-3 sticky-unlock deploy added a join
 *     LEFT JOIN "lesson_history_summary" lhs ON lhs."userId" = $1 ...
 * but `lesson_history_summary."userId"` is `character varying`, whereas the
 * other history tables joined in the SAME query
 * (`user_progress_history`, `progress_speak`, `history_roleplay_livekit`)
 * store `userId` as `uuid`. Postgres infers the `$1` parameter as `uuid`
 * from those earlier comparisons, so the uncast `lhs."userId" = $1` becomes
 * `character varying = uuid` →
 *     QueryFailedError: operator does not exist: character varying = uuid
 * The whole getLessonSummaries query throws, the controller swallows it
 * (best-effort) and returns zeroed summaries → blank LearnPath.
 *
 * Fix (FE-impact=0): cast the varchar side to uuid so the whole query
 * agrees on one type: `lhs."userId"::uuid = $1`.
 *
 * This test reads the service source as a string and asserts the cast is
 * present on the lesson_history_summary join. A future refactor that drops
 * the cast re-introduces the type mismatch and fails this test.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('LearningService — lesson_history_summary userId cast (regression)', () => {
  const SERVICE_PATH = path.join(__dirname, 'learning.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  it('joins lesson_history_summary with userId cast to uuid', () => {
    const fromIdx = source.indexOf('LEFT JOIN "lesson_history_summary" lhs');
    expect(fromIdx).toBeGreaterThan(0);
    // Scan the ON clause region (up to the WHERE that closes the query).
    const whereIdx = source.indexOf('WHERE lb."id" = ANY', fromIdx);
    expect(whereIdx).toBeGreaterThan(fromIdx);
    const region = source.slice(fromIdx, whereIdx);
    // The userId comparison must cast the varchar column to uuid.
    expect(region).toMatch(/lhs\."userId"::uuid\s*=\s*\$1/);
  });

  it('forbidden pattern — uncast lhs."userId" = $1 (re-introduces varchar=uuid)', () => {
    const fromIdx = source.indexOf('LEFT JOIN "lesson_history_summary" lhs');
    const whereIdx = source.indexOf('WHERE lb."id" = ANY', fromIdx);
    const region = source.slice(fromIdx, whereIdx);
    // An uncast comparison (no ::uuid before "= $1") is forbidden.
    expect(region).not.toMatch(/lhs\."userId"\s*=\s*\$1/);
  });
});
