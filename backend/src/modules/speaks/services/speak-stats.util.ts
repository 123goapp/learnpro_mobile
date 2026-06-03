/**
 * 2026-06-03: Speak screen "Đã hoàn thành" (Completed) stat fix.
 *
 * The Speak screen shows three summary cards mapped to the response `summary`:
 *   📖 "Tổng cộng" (Total)      -> totalWordsDone
 *   ✅ "Đã hoàn thành" (Completed) -> totalWordsCompleted
 *   📝 "Còn lại" (Remaining)    -> totalWordsRemaining
 *
 * Bug: the summary was computed GLOBALLY across ALL six levels — `totalWordsDone`
 * summed words+sentences of every lesson, and `totalWordsCompleted` counted
 * `learnedWordIds` from EVERY progress row, including lessons ABOVE the user's
 * unlocked level. That contradicted the per-lesson `completionStatus`, which is
 * already level-gated (null when speakLevel > maxLevel). E.g. an A1 user who had
 * tapped 3 words inside a level-3 lesson saw "Đã hoàn thành = 3" against a
 * 1200-item all-levels total — both wrong.
 *
 * Product decision (2026-06-03): count by WORD/ITEM but ONLY within the lessons
 * the user has unlocked (level in [1, maxLevel]); learned words inside locked
 * (above-level) lessons must NOT count. These helpers are pure so the rule can be
 * regression-locked without a DB.
 */

export interface SpeakStatsLessonInput {
  /** Numeric learning_level.name for the lesson (0/NaN when unknown). */
  speakLevel?: number | string | null;
  /** words + sentences for this lesson. */
  totalItems?: number | null;
  /** progress.learnedWordIds for this lesson (content-row IDs the user learned). */
  learnedWordIds?: number[] | null;
}

export interface SpeakStatsSummary {
  totalWordsDone: number;
  totalWordsCompleted: number;
  totalWordsRemaining: number;
}

/**
 * A lesson is "in scope" for the summary iff its level is unlocked for the user,
 * i.e. 1 <= speakLevel <= maxLevel. This mirrors the per-lesson completionStatus
 * gate so the summary stays consistent with what the FE renders as completable.
 */
export function isLessonInLevelScope(
  speakLevel: number | string | null | undefined,
  maxLevel: number,
): boolean {
  const lvl = Number(speakLevel);
  return Number.isFinite(lvl) && lvl > 0 && lvl <= maxLevel;
}

/**
 * Compute the Speak summary trio (Total / Completed / Remaining) counting items
 * only in unlocked lessons. Completed = distinct learned content IDs across those
 * unlocked lessons; Remaining = Total - Completed (never negative).
 */
export function computeSpeakStats(
  lessons: Iterable<SpeakStatsLessonInput>,
  maxLevel: number,
): SpeakStatsSummary {
  let totalItems = 0;
  const learned = new Set<number>();
  for (const lesson of lessons) {
    if (!isLessonInLevelScope(lesson.speakLevel, maxLevel)) continue;
    totalItems += Math.max(0, Number(lesson.totalItems) || 0);
    for (const id of lesson.learnedWordIds ?? []) {
      learned.add(id);
    }
  }
  const totalWordsCompleted = learned.size;
  return {
    totalWordsDone: totalItems,
    totalWordsCompleted,
    totalWordsRemaining: Math.max(0, totalItems - totalWordsCompleted),
  };
}
