/**
 * Regression test for the "no Restart popup for in-progress lesson" bug.
 *
 * Symptom: iOS shows the bare introduction popup (no Restart button) when
 * the user re-opens a lesson they previously completed and just started
 * a fresh session of.
 *
 * Root cause: the LATERAL subqueries that aggregate progress for the
 * lesson list used `ORDER BY h."updatedAt" DESC` — after `(complete →
 * replay)`, the *fresher* zero-progress row was returned instead of the
 * meaningful completed row, so `learningCompletionPercentage = 0` →
 * `learningProgress = 0` → iOS picked `.introduction` over
 * `.readyToContinue`.
 *
 * Fix in `learning.service.ts`: re-order each LATERAL by
 * `completionPercentage DESC NULLS LAST, updatedAt DESC`. The
 * single-row case is unchanged; duplicate-row case now returns the
 * meaningful row.
 *
 * This test reads the service source as a string and asserts the new
 * ORDER BY pattern is present for ALL THREE progress sources (learning /
 * speak / roleplay). A future refactor that drops the percentage-first
 * ordering will fail this test.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('LearningService — progress LATERAL ordering (regression)', () => {
  const SERVICE_PATH = path.join(__dirname, 'learning.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  it('user_progress_history LATERAL orders by completionPercentage first', () => {
    // The chunk between the `user_progress_history` FROM and its LIMIT
    // must contain a percentage-first ORDER BY. We scan that region.
    const fromIdx = source.indexOf('FROM "user_progress_history" h');
    expect(fromIdx).toBeGreaterThan(0);
    const limitIdx = source.indexOf('LIMIT 1', fromIdx);
    expect(limitIdx).toBeGreaterThan(fromIdx);
    const region = source.slice(fromIdx, limitIdx);
    expect(region).toMatch(
      /ORDER BY[^]*?h\."completionPercentage"\s+DESC[^]*?NULLS LAST[^]*?h\."updatedAt"\s+DESC/,
    );
  });

  it('progress_speak LATERAL orders by completionPercentage first', () => {
    const fromIdx = source.indexOf('FROM "progress_speak" h');
    expect(fromIdx).toBeGreaterThan(0);
    const limitIdx = source.indexOf('LIMIT 1', fromIdx);
    expect(limitIdx).toBeGreaterThan(fromIdx);
    const region = source.slice(fromIdx, limitIdx);
    expect(region).toMatch(
      /ORDER BY[^]*?h\."completionPercentage"\s+DESC[^]*?NULLS LAST[^]*?h\."updatedAt"\s+DESC/,
    );
  });

  it('history_roleplay_livekit LATERAL orders by completionPercentage first', () => {
    const fromIdx = source.indexOf('FROM "history_roleplay_livekit" h');
    expect(fromIdx).toBeGreaterThan(0);
    const limitIdx = source.indexOf('LIMIT 1', fromIdx);
    expect(limitIdx).toBeGreaterThan(fromIdx);
    const region = source.slice(fromIdx, limitIdx);
    expect(region).toMatch(
      /ORDER BY[^]*?h\."completionPercentage"\s+DESC[^]*?NULLS LAST[^]*?h\."updatedAt"\s+DESC/,
    );
  });

  it('forbidden pattern — bare ORDER BY updatedAt in any progress LATERAL', () => {
    // This catches the most common regression: someone "tidies" the ORDER
    // BY back to its old form. Each of the 3 progress LATERAL blocks
    // must NOT have an ORDER BY that's just by updatedAt without the
    // percentage column ahead of it.
    const tables = [
      '"user_progress_history"',
      '"progress_speak"',
      '"history_roleplay_livekit"',
    ];
    for (const tableLit of tables) {
      const fromIdx = source.indexOf(`FROM ${tableLit} h`);
      const limitIdx = source.indexOf('LIMIT 1', fromIdx);
      const region = source.slice(fromIdx, limitIdx);
      // Bare "ORDER BY h.\"updatedAt\" DESC" without preceding
      // completionPercentage is forbidden.
      const bareUpdatedAtOnly = /ORDER BY\s+h\."updatedAt"\s+DESC\s*\n[^]*?LIMIT/;
      // Allow the regex above to match only when no completionPercentage
      // appears before it inside the same ORDER BY. We approximate that
      // by requiring "completionPercentage" to appear between the ORDER
      // BY and LIMIT.
      const orderByIdx = region.search(/ORDER BY/);
      const afterOrderBy = region.slice(orderByIdx);
      const hasPercentageInOrderBy = /completionPercentage/.test(afterOrderBy);
      expect(hasPercentageInOrderBy).toBe(true);
      // Sanity: the bareUpdatedAtOnly pattern shouldn't match either.
      // (We compute it just to fail loudly with a clear assertion.)
      const matchBare = region.match(bareUpdatedAtOnly);
      if (matchBare && !hasPercentageInOrderBy) {
        throw new Error(
          `${tableLit} LATERAL uses bare "ORDER BY updatedAt DESC" — ` +
            `this regresses the in-progress-popup bug.`,
        );
      }
    }
  });
});
