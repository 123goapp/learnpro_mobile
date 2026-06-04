/**
 * Regression tests for the Result-screen score & delta fix.
 *
 * BUG (production): the Result-screen builders in `lessons.service.ts`
 * (buildLearningResult / getSpeakResult / getRoleplayResult / getOverallResult)
 * defined "previous practice" as `histories.slice(1)` and computed the DISPLAYED
 * score as an average over EVERY row ever. But `evaluation_histories` stores ONE
 * ROW PER UTTERANCE/SENTENCE (no session id), so:
 *   - a FIRST-TIME learner (one session of N sentences) was shown a bogus delta,
 *     because N-1 of their own sentences became "previous"; and
 *   - the displayed score averaged ALL sessions instead of just this one.
 *
 * REQUIREMENT (user):
 *   - the displayed score = THIS practice session's score only ("Riêng lần này");
 *   - delta = (this session's score) − (the SINGLE immediately-previous session's
 *     score) for the SAME content ("Chỉ 1 lần gần nhất");
 *   - the averaging FORMULA itself is unchanged — only the SET of rows changes;
 *   - a brand-new learner shows NO delta.
 *
 * FIX: `splitLatestSessions()` clusters rows into sessions by a time-gap on
 * createdAt and returns `{ current, previous }` — the rows of the most-recent
 * session and of the single immediately-previous session (previous = [] when
 * there is only one session).
 *
 * These tests assert the BEHAVIOR of that splitter directly (fail-before /
 * pass-after vs the old slice(1)), plus a source lock so a future refactor can't
 * quietly bring slice(1) back.
 */

import * as fs from 'fs';
import * as path from 'path';
import { splitLatestSessions, SESSION_GAP_MS } from './session-delta.util';

// Build a row at `minutesAgo` minutes before a fixed anchor, carrying a score.
const ANCHOR = new Date('2026-06-03T12:00:00.000Z').getTime();
function row(minutesAgo: number, finalScore: number) {
  return { createdAt: new Date(ANCHOR - minutesAgo * 60_000), finalScore };
}
// Rows MUST be passed newest-first (DESC), matching the production queries.

describe('splitLatestSessions — session-aware current/previous splitter', () => {
  it('first-time user (single session of many sentences) → current = all, previous = none', () => {
    // 3 sentences scored within ~1 minute = ONE session. Old slice(1) wrongly
    // returned 2 of these as "previous"; the fix returns none.
    const histories = [row(0, 91), row(0.3, 89), row(0.6, 63)];
    const { current, previous } = splitLatestSessions(histories);
    expect(current).toHaveLength(3);
    expect(previous).toEqual([]);
  });

  it('two sessions split by a long gap → current = newer, previous = older only', () => {
    // Current session: 2 rows ~now. Previous session: 2 rows ~20 min earlier.
    const cur1 = row(0, 90);
    const cur2 = row(0.5, 88);
    const prev1 = row(20, 70);
    const prev2 = row(20.5, 72);
    const { current, previous } = splitLatestSessions([cur1, cur2, prev1, prev2]);
    expect(current).toHaveLength(2);
    expect(current).toContain(cur1);
    expect(current).toContain(cur2);
    expect(previous).toHaveLength(2);
    expect(previous).toContain(prev1);
    expect(previous).toContain(prev2);
    expect(previous).not.toContain(cur1);
  });

  it('reproduces the example: RolePlay 90 this session vs 89 last → delta +1', () => {
    // Displayed score = current-session average; delta = current − previous
    // session average. Single row per session here, so the example holds exactly.
    const histories = [row(0, 90), row(22, 89)];
    const avg = (rows: { finalScore: number }[]) =>
      rows.reduce((s, r) => s + r.finalScore, 0) / rows.length;
    const { current, previous } = splitLatestSessions(histories);
    expect(current).toHaveLength(1);
    expect(previous).toHaveLength(1);
    const delta = avg(current) - avg(previous); // 90 - 89
    expect(delta).toBe(1);
  });

  it('in-session pause under the gap stays one session', () => {
    // A 9-minute pause is still ONE session at the 10-min default.
    const histories = [row(0, 80), row(9, 60)];
    const { current, previous } = splitLatestSessions(histories);
    expect(current).toHaveLength(2);
    expect(previous).toEqual([]);
  });

  it('three sessions → previous is ONLY the single immediately-previous session', () => {
    // The oldest session must NOT leak into "previous" — delta compares against
    // exactly one prior session.
    const cur = row(0, 95);
    const mid1 = row(30, 80);
    const mid2 = row(30.4, 82);
    const old = row(120, 50);
    const { current, previous } = splitLatestSessions([cur, mid1, mid2, old]);
    expect(current).toHaveLength(1);
    expect(current).toContain(cur);
    expect(previous).toHaveLength(2);
    expect(previous).toContain(mid1);
    expect(previous).toContain(mid2);
    expect(previous).not.toContain(old);
    expect(previous).not.toContain(cur);
  });

  it('empty / single-row inputs are safe → no previous', () => {
    expect(splitLatestSessions([])).toEqual({ current: [], previous: [] });
    const single = splitLatestSessions([row(0, 77)]);
    expect(single.current).toHaveLength(1);
    expect(single.previous).toEqual([]);
  });

  it('default gap is 10 minutes', () => {
    expect(SESSION_GAP_MS).toBe(600000);
  });
});

describe('lessons.service.ts — Result-screen delta source lock', () => {
  const SERVICE_PATH = path.join(__dirname, 'lessons.service.ts');
  let source = '';
  beforeAll(() => {
    // Strip block + line comments so the "forbidden" assertions don't
    // false-positive on prose explaining why slice(1) was removed.
    source = fs
      .readFileSync(SERVICE_PATH, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  });

  it('no builder defines "previous" via the broken slice(1)', () => {
    // The bug signature: slicing a per-utterance history array by 1.
    expect(source).not.toMatch(/histories\.slice\(1\)/);
  });

  it('all four builders use the session-aware splitter', () => {
    const uses = source.match(/splitLatestSessions\(/g) ?? [];
    // buildLearningResult (1) + getSpeakResult (1) + getRoleplayResult (1) +
    // getOverallResult clusters per evaluation type (3) = 6 call sites.
    expect(uses).toHaveLength(6);
  });
});
