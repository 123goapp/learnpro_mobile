/**
 * Session-aware splitter for Result-screen scores & deltas.
 *
 * WHAT A "SESSION" IS
 * -------------------
 * One practice session = one run of a piece of content (one Learning run, one
 * Speak run, one RolePlay run). The Result screen must show THIS session's
 * score and a delta vs the SINGLE most-recent PREVIOUS session of the same
 * content:
 *
 *   delta = score(current session) − score(previous session)
 *
 * (e.g. RolePlay A scored 90 this session vs 89 last session → delta = +1).
 * A first-time learner has no previous session → no delta.
 *
 * WHY WE HAVE TO RECONSTRUCT SESSIONS
 * -----------------------------------
 * `evaluation_histories` stores ONE ROW PER UTTERANCE / PER SENTENCE and
 * carries NO session id. The builders previously used `histories.slice(1)`,
 * which merely dropped the single newest utterance — so a first-time learner's
 * N sentences were split into "1 current + (N-1) previous" and showed a bogus
 * delta, and the displayed score averaged EVERY session ever instead of just
 * this one.
 *
 * THE FIX
 * -------
 * Cluster rows by a time-gap on `createdAt`: consecutive rows closer than
 * `gapMs` belong to the same session; a larger gap starts a new one.
 * Production data shows in-session gaps stay under ~3 min while two distinct
 * sessions sit ~20 min apart, so the 10-minute default separates them with
 * margin. `splitLatestSessions` returns the rows of the current session and of
 * the single immediately-previous session (the latter is `[]` for a first-time
 * learner). Callers compute the displayed score over `current` and the delta
 * against `previous`.
 */

/** Default gap that separates two distinct practice sessions: 10 minutes. */
export const SESSION_GAP_MS = 10 * 60 * 1000;

interface TimedRow {
  // Optional/nullable to match TypeORM's `createdAt?: Date` base column. A row
  // without a timestamp can't anchor a session boundary, so it never splits.
  createdAt?: Date | string | null;
}

export interface SessionSplit<T> {
  /** Rows of the most-recent (current) practice session. */
  current: T[];
  /** Rows of the single immediately-previous session; `[]` when first-time. */
  previous: T[];
}

/**
 * Split rows ordered NEWEST-FIRST (DESC by createdAt) into the current session
 * and the single immediately-previous session.
 *
 * @param historiesDesc rows sorted DESC by createdAt (newest first)
 * @param gapMs gap that starts a new session (default 10 min)
 */
export function splitLatestSessions<T extends TimedRow>(
  historiesDesc: T[],
  gapMs: number = SESSION_GAP_MS,
): SessionSplit<T> {
  if (historiesDesc.length === 0) return { current: [], previous: [] };

  // Index of the first row that begins the NEXT session after `start`.
  const nextBoundary = (start: number): number => {
    for (let i = start + 1; i < historiesDesc.length; i++) {
      const newer = historiesDesc[i - 1].createdAt;
      const older = historiesDesc[i].createdAt;
      if (newer == null || older == null) continue;
      if (new Date(newer).getTime() - new Date(older).getTime() > gapMs) {
        return i;
      }
    }
    return historiesDesc.length;
  };

  const endOfCurrent = nextBoundary(0);
  const endOfPrevious = nextBoundary(endOfCurrent);
  return {
    current: historiesDesc.slice(0, endOfCurrent),
    previous: historiesDesc.slice(endOfCurrent, endOfPrevious),
  };
}
