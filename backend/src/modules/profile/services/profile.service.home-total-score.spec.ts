/**
 * Regression lock for the 2026-06-03 "Home tổng điểm luôn là 91" bug.
 *
 * The profile endpoint (ProfileService → data.evaluation) used to hardcode
 * `totalScoreCurrent: 91` — a stale placeholder that happens to equal
 * `levelMaxScoreRange[Level.C1]`. The FE decodes `totalScoreCurrent` into
 * `ScoreModel.total` (UserProfileResponse.swift) and renders it as the Home
 * screen's total score, so EVERY user saw 91 regardless of real progress
 * (real `user_evaluation_summaries.total_score` values were 35–56).
 *
 * Fix: use the real snapshot value from `getEvaluationSnapshot`
 * (`evaluation.totalScoreCurrent`), rounded to an int — never a literal.
 *
 * Lock: source-scan only (matches the evaluation suite's import-light style).
 * If a future refactor re-introduces a hardcoded constant for this field,
 * the assertion below fails fast.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('ProfileService — Home total score (2026-06-03 regression)', () => {
  const SERVICE_PATH = path.join(__dirname, 'profile.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  it('does NOT hardcode totalScoreCurrent to a literal 91', () => {
    expect(source).not.toMatch(/totalScoreCurrent:\s*91\b/);
  });

  it('derives totalScoreCurrent from the real evaluation snapshot value', () => {
    expect(source).toMatch(
      /totalScoreCurrent:\s*Math\.round\(Number\(evaluation\?\.totalScoreCurrent\s*\?\?\s*0\)\)/,
    );
  });
});
