/**
 * Regression (2026-06-13): Home total-score delta chip ("↑12") disappeared.
 *
 * Root cause: when Home switched to the per-level snapshot (2026-06-11), the
 * GLOBAL getEvaluationSnapshot returned `totalScoreDelta` but the per-level
 * getLevelScopedSnapshot HARD-CODED `totalScoreDelta: null` → FE
 * (`data.evaluation.totalScoreDelta`) always got null → chip hidden.
 *
 * Fix: per-level snapshot computes the real delta = the latest-updated lesson's
 * `dimensions.trend.delta.totalEvaluationScore` in that level (the session the
 * learner just practised), null only when there is no prior session.
 *
 * Lock: getLevelScopedSnapshot must NOT hard-code null and must source the
 * delta from the trend column (latest lesson) — fail loudly if a refactor
 * reverts it.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('EvaluationService — per-level totalScoreDelta (regression)', () => {
  const SRC = path.join(__dirname, 'evaluation.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SRC, 'utf8');
  });

  function levelSnapshotRegion(): string {
    const start = source.indexOf('private async getLevelScopedSnapshot(');
    expect(start).toBeGreaterThan(0);
    return source.slice(start, start + 7000);
  }

  it('does NOT hard-code totalScoreDelta to null', () => {
    const region = levelSnapshotRegion();
    expect(region).not.toContain('totalScoreDelta: null');
  });

  it('sources the delta from the latest lesson trend.delta and rounds it', () => {
    const region = levelSnapshotRegion();
    // SQL pulls the most-recently-updated lesson's delta from the trend column
    expect(region).toContain("dimensions->'trend'->'delta'->>'totalEvaluationScore'");
    expect(region).toContain('ORDER BY updated_at DESC');
    // returned field: real number when present, null only when no prior session
    expect(region).toMatch(
      /totalScoreDelta:\s*r\.total_delta != null \? Math\.round\(num\(r\.total_delta\)\) : null/,
    );
  });
});
