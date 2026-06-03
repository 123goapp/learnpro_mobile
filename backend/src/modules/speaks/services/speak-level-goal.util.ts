/**
 * 2026-06-03: Speak screen "filter by Level" support.
 *
 * The iOS Speak screen buckets each lesson into a filter tab by matching the
 * lesson's `typeGoal` against an entry in the response `goals[]`
 * (SpeakService.swift: `categoryId: $0.typeGoal`; tabs from `goals`). It does NOT
 * read `levelName`. Product wants the tabs to be LEVELS, so for SPEAK lessons we
 * surface the English level label (Beginner..Expert) as the `typeGoal` bucket;
 * My Vocab folders keep their own bucket. These helpers are response-only — the
 * DB `typeGoal`/`typeLevel` columns are never modified.
 */
import { LEVEL_DISPLAY_ORDER, resolveLevelDisplayName } from '../../../common/enums/level.enum';
import { TypeGoalSpeak, TypeSpeak } from '../entities/speak.entity';

export interface SpeakGoalBucketInput {
  typeLearning?: TypeSpeak | null;
  /** CEFR code carried on the row (`speak.typeLevel`), e.g. "B1". */
  typeLevel?: string | null;
  /** Numeric `learning_level.name` ("1".."6") via the levelSpeak relation. */
  numericLevelName?: string | number | null;
  /** Original DB `typeGoal` (theme) — used as a last-resort fallback. */
  fallbackTypeGoal?: string | null;
}

/**
 * Resolve which filter tab (bucket) a lesson belongs to.
 * - FOLDER (My Vocab) lessons keep their own goal bucket ("My Vocab").
 * - SPEAK lessons bucket by their English level label (Beginner..Expert).
 * - Falls back to the original theme `typeGoal`, then null, if no level resolves.
 */
export function resolveSpeakGoalBucket(input: SpeakGoalBucketInput): string | null {
  const { typeLearning, typeLevel, numericLevelName, fallbackTypeGoal } = input;
  if (typeLearning === TypeSpeak.FOLDER) {
    return fallbackTypeGoal ?? TypeGoalSpeak.My_Vocab;
  }
  return resolveLevelDisplayName(typeLevel, numericLevelName) ?? fallbackTypeGoal ?? null;
}

/**
 * Build the FE filter-tab list: "My Vocab" first, then the level labels that
 * ACTUALLY have lessons, in A1->C2 order. Only present levels are emitted so the
 * FE never shows a dead/empty level tab ("chọn bị trống").
 */
export function buildSpeakGoals(bucketsInUse: Iterable<string | null | undefined>): string[] {
  const present = new Set(Array.from(bucketsInUse).filter((g): g is string => !!g));
  const levelGoals = LEVEL_DISPLAY_ORDER.filter((lvl) => present.has(lvl));
  return [TypeGoalSpeak.My_Vocab, ...levelGoals];
}
