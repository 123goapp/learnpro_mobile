/**
 * 2026-06-03: Speak per-lesson completion denominator fix.
 *
 * `SpeaksService.getTotalWordsForLesson` used to return `speak.steps.length` (the
 * number of STEPS) as the denominator for `completionPercentage`
 * (= learnedWordIds.length / total) in both `confirmNextWord` and the progress
 * snapshot path. The denominator must be the number of LEARNABLE CONTENT ITEMS
 * (words + sentences), not the step count. It was latent only because the current
 * data happens to store exactly one content row per step (20 steps == 20 contents)
 * — any lesson where steps != content rows would mis-compute the percentage, flip
 * `completionStatus` early/late, and award/withhold the COMPLETE_LESSON_SPEAK coin
 * wrongly.
 *
 * This mirrors the per-lesson total used by `findAll` (prefer the stored
 * `speak.words`/`speak.sentences` columns when > 0, else count content rows by
 * type via `inferFolderItemType`). Pure so it can be regression-locked w/o a DB.
 */
import { inferFolderItemType } from '@modules/analysis/utils/english-validation';
import { FolderItemType } from 'src/common/enums/folder-item-type.enum';

export interface SpeakContentLike {
  content?: string | null;
}

export interface SpeakStepLike {
  speakContents?: SpeakContentLike[] | null;
}

export interface LessonItemCountInput {
  /** Stored editorial word count (`speak.words`); used when > 0. */
  words?: number | null;
  /** Stored editorial sentence count (`speak.sentences`); used when > 0. */
  sentences?: number | null;
  /** Steps with their content rows, used to count by type as fallback. */
  steps?: (SpeakStepLike | null | undefined)[] | null;
}

/** Count content rows split into words vs sentences by `inferFolderItemType`. */
export function countSpeakContentTypes(
  steps?: (SpeakStepLike | null | undefined)[] | null,
): { words: number; sentences: number } {
  let words = 0;
  let sentences = 0;
  for (const step of steps ?? []) {
    for (const content of step?.speakContents ?? []) {
      if (inferFolderItemType(content?.content ?? '') === FolderItemType.WORD) {
        words += 1;
      } else {
        sentences += 1;
      }
    }
  }
  return { words, sentences };
}

/**
 * Total learnable items for a lesson = words + sentences, preferring the stored
 * columns (each when > 0) and falling back to the counted content rows. Mirrors
 * the per-lesson total in `SpeaksService.findAll`.
 */
export function resolveLessonItemTotal(input: LessonItemCountInput): number {
  const counted = countSpeakContentTypes(input.steps);
  const words =
    typeof input.words === 'number' && input.words > 0 ? input.words : counted.words;
  const sentences =
    typeof input.sentences === 'number' && input.sentences > 0
      ? input.sentences
      : counted.sentences;
  return words + sentences;
}
