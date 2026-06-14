/**
 * Regression — Home total-score delta ("↑N / ↓N").
 *
 * 2026-06-13: restored the chip (per-lesson trend proxy).
 * 2026-06-14 (Mục 1 audit): that proxy was WRONG — it showed the per-lesson
 * recompute delta (e.g. a Speak lesson 85→75 = ↓10) instead of the change of the
 * Home TOTAL (1→38 = +37). Replaced with a real per-(user,level) SNAPSHOT taken
 * at session boundaries (result-screen views): delta = current total − previous
 * total, null first time.
 * 2026-06-14 (refine): a session that DOESN'T move the total must show delta = 0,
 * not the stale previous delta. Baseline is now picked by a time-gap session
 * boundary (gap ≥ 10' = new session → baseline = previous session total; gap < 10'
 * = same session → keep baseline = prevTotal − prevDelta, no flicker across the
 * multiple snapshot calls per session).
 *
 * Locks: getLevelScopedSnapshot reads delta from the snapshot table (NOT the old
 * trend ARRAY_AGG); snapshotHomeTotal computes delta = current − gap-based baseline
 * (null on first); the recompute handler chốt the snapshot.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('EvaluationService — Home totalScoreDelta via snapshot (regression)', () => {
  const SRC = path.join(__dirname, 'evaluation.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SRC, 'utf8');
  });

  function region(header: string, len = 4000): string {
    const start = source.indexOf(header);
    expect(start).toBeGreaterThan(0);
    return source.slice(start, start + len);
  }

  it('getLevelScopedSnapshot reads delta from the snapshot table, NOT the old trend proxy', () => {
    const r = region('private async getLevelScopedSnapshot(', 7000);
    expect(r).toContain('UserLevelScoreSnapshot');
    expect(r).toMatch(/totalScoreDelta\s*=\s*\n?\s*snap && snap\.totalDelta != null/);
    // old wrong proxy must be gone
    expect(r).not.toContain("dimensions->'trend'->'delta'->>'totalEvaluationScore'");
    expect(r).not.toContain('r.total_delta');
  });

  it('snapshotHomeTotal: delta = current − baseline phiên trước (gap-based), 0 khi không đổi, null first time', () => {
    const r = region('async snapshotHomeTotal(', 2800);
    expect(r).toContain('getLevelScopedSnapshot(userId, level)');
    expect(r).toContain('UserLevelScoreSnapshot');
    // first time → delta null
    expect(r).toMatch(/totalDelta:\s*null/);
    // 2026-06-14: baseline theo ranh giới phiên (time-gap), KHÔNG còn "chỉ ghi khi đổi"
    expect(r).toContain('SESSION_GAP_MS');
    expect(r).toMatch(/gapMs\s*>=\s*SESSION_GAP_MS\s*\?\s*prevTotal\s*:\s*prevTotal - prevDelta/);
    expect(r).toContain('existing.totalDelta = current - baseline');
    // logic cũ "chỉ ghi khi đổi" đã bỏ → phiên không đổi total ⇒ delta = 0 (không stale)
    expect(r).not.toContain('if (current !== prev)');
    expect(r).not.toContain('existing.totalDelta = current - prev');
  });

  it('the recompute handler chốt the snapshot after the lesson summary write', () => {
    const r = region('async handleLessonSummaryRecompute(', 900);
    const refreshIdx = r.indexOf('this.refreshLessonSummary(');
    const snapIdx = r.indexOf('this.snapshotHomeTotal(userId)');
    expect(refreshIdx).toBeGreaterThan(0);
    expect(snapIdx).toBeGreaterThan(refreshIdx);
  });
});
