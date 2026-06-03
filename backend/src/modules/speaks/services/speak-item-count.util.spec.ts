/**
 * Regression lock for the 2026-06-03 "Speak per-lesson completion denominator
 * counted STEPS not content items" fix.
 *
 * Root cause: `SpeaksService.getTotalWordsForLesson` returned `speak.steps.length`
 * as the denominator for `completionPercentage` (= learnedWordIds.length / total)
 * in both `confirmNextWord` and the progress-snapshot path. The denominator must
 * be the number of learnable CONTENT ITEMS (words + sentences). It was latent only
 * because the current data stores exactly one content row per step; any lesson
 * where steps != content rows would mis-compute the percentage, flip
 * `completionStatus` early/late, and award/withhold the completion coin wrongly.
 *
 * These locks fail if the denominator reverts to a step count or stops mirroring
 * findAll's stored-column-preferred item total.
 */
import {
  countSpeakContentTypes,
  resolveLessonItemTotal,
} from './speak-item-count.util';

describe('Speak lesson item count (2026-06-03 completion-denominator fix)', () => {
  describe('countSpeakContentTypes', () => {
    it('classifies single tokens as words and multi-word/punctuated as sentences', () => {
      const steps = [
        { speakContents: [{ content: 'position' }, { content: 'duties' }] },
        { speakContents: [{ content: 'I work here.' }, { content: 'What is your job' }] },
      ];
      expect(countSpeakContentTypes(steps)).toEqual({ words: 2, sentences: 2 });
    });

    it('handles empty / missing steps and contents', () => {
      expect(countSpeakContentTypes(undefined)).toEqual({ words: 0, sentences: 0 });
      expect(countSpeakContentTypes([])).toEqual({ words: 0, sentences: 0 });
      expect(countSpeakContentTypes([{ speakContents: null }, null])).toEqual({
        words: 0,
        sentences: 0,
      });
    });
  });

  describe('resolveLessonItemTotal', () => {
    it('counts content items across steps — NOT the number of steps', () => {
      // 2 steps but 4 content items: the buggy steps.length would have returned 2.
      const steps = [
        { speakContents: [{ content: 'one' }, { content: 'two' }] },
        { speakContents: [{ content: 'three' }, { content: 'four' }] },
      ];
      expect(resolveLessonItemTotal({ steps })).toBe(4);
      expect(resolveLessonItemTotal({ steps })).not.toBe(2); // not the step count
    });

    it('prefers stored words/sentences columns when > 0', () => {
      const steps = [{ speakContents: [{ content: 'x' }] }];
      // Stored columns win over the single counted content row.
      expect(resolveLessonItemTotal({ words: 10, sentences: 10, steps })).toBe(20);
    });

    it('falls back to counted content when a stored column is 0/missing', () => {
      const steps = [
        { speakContents: [{ content: 'alpha' }, { content: 'A full sentence.' }] },
      ];
      // words col missing -> count words (1); sentences col 0 -> count sentences (1)
      expect(resolveLessonItemTotal({ sentences: 0, steps })).toBe(2);
      // words col present, sentences col missing -> 5 + counted 1 sentence
      expect(resolveLessonItemTotal({ words: 5, steps })).toBe(6);
    });

    it('returns 0 for a lesson with no steps and no stored columns', () => {
      expect(resolveLessonItemTotal({})).toBe(0);
    });
  });
});
