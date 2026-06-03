/**
 * Regression lock for the 2026-06-03 "Speak screen — 'Đã hoàn thành' (Completed)
 * stat is wrong" fix.
 *
 * Root cause: the Speak summary trio (Tổng cộng / Đã hoàn thành / Còn lại) was
 * computed GLOBALLY across all six levels. `totalWordsDone` summed every lesson's
 * items and `totalWordsCompleted` counted learnedWordIds from EVERY progress row —
 * including lessons ABOVE the user's unlocked level, which the per-lesson
 * completionStatus gate already treats as locked (null). A real A1 user (maxLevel
 * 1) had tapped 3 words inside a level-3 lesson and saw "Đã hoàn thành = 3" against
 * a 1200-item all-levels total — both wrong.
 *
 * Product decision: count by WORD/ITEM but ONLY within unlocked lessons
 * (level in [1, maxLevel]); learned words inside above-level lessons must NOT
 * count. These locks fail if a future change reverts to all-levels counting or
 * starts counting learned words from locked lessons.
 */
import {
  computeSpeakStats,
  isLessonInLevelScope,
  SpeakStatsLessonInput,
} from './speak-stats.util';

describe('Speak summary stats (2026-06-03 "Đã hoàn thành" level-scope fix)', () => {
  describe('isLessonInLevelScope', () => {
    it('includes lessons at or below the unlocked level', () => {
      expect(isLessonInLevelScope(1, 3)).toBe(true);
      expect(isLessonInLevelScope(3, 3)).toBe(true);
      expect(isLessonInLevelScope('2', 3)).toBe(true);
    });

    it('excludes lessons above the unlocked level', () => {
      expect(isLessonInLevelScope(4, 3)).toBe(false);
      expect(isLessonInLevelScope(3, 1)).toBe(false);
    });

    it('excludes unknown / non-positive levels', () => {
      expect(isLessonInLevelScope(0, 3)).toBe(false);
      expect(isLessonInLevelScope(null, 3)).toBe(false);
      expect(isLessonInLevelScope(undefined, 3)).toBe(false);
      expect(isLessonInLevelScope(NaN, 3)).toBe(false);
    });
  });

  describe('computeSpeakStats', () => {
    it('reproduces the reported bug case: counts only unlocked-level items/words', () => {
      // A1 user (maxLevel 1). Their only learned words are 3 items inside a
      // LEVEL-3 lesson (above their level). Level 1 has 200 unlocked items.
      const lessons: SpeakStatsLessonInput[] = [
        { speakLevel: 1, totalItems: 200, learnedWordIds: [] }, // unlocked, none learned
        { speakLevel: 3, totalItems: 20, learnedWordIds: [4548, 4550, 4551] }, // LOCKED
      ];
      const summary = computeSpeakStats(lessons, 1);
      // Old (buggy) behaviour would have been done=220, completed=3.
      expect(summary).toEqual({
        totalWordsDone: 200,
        totalWordsCompleted: 0,
        totalWordsRemaining: 200,
      });
    });

    it('counts learned words only for unlocked lessons, deduped across lessons', () => {
      const lessons: SpeakStatsLessonInput[] = [
        { speakLevel: 1, totalItems: 20, learnedWordIds: [1, 2, 3] },
        { speakLevel: 2, totalItems: 20, learnedWordIds: [3, 4] }, // 3 already counted
        { speakLevel: 5, totalItems: 100, learnedWordIds: [99, 98] }, // locked -> ignored
      ];
      const summary = computeSpeakStats(lessons, 2);
      expect(summary.totalWordsDone).toBe(40); // 20 + 20 (level 5 excluded)
      expect(summary.totalWordsCompleted).toBe(4); // {1,2,3,4}
      expect(summary.totalWordsRemaining).toBe(36);
    });

    it('never returns negative remaining even if learned exceeds counted items', () => {
      const lessons: SpeakStatsLessonInput[] = [
        { speakLevel: 1, totalItems: 2, learnedWordIds: [1, 2, 3, 4, 5] },
      ];
      const summary = computeSpeakStats(lessons, 1);
      expect(summary.totalWordsCompleted).toBe(5);
      expect(summary.totalWordsRemaining).toBe(0);
    });

    it('returns zeros when no lesson is unlocked', () => {
      const lessons: SpeakStatsLessonInput[] = [
        { speakLevel: 4, totalItems: 50, learnedWordIds: [1, 2] },
      ];
      expect(computeSpeakStats(lessons, 1)).toEqual({
        totalWordsDone: 0,
        totalWordsCompleted: 0,
        totalWordsRemaining: 0,
      });
    });
  });
});
