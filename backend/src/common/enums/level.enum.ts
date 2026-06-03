export enum Level {
  A1 = 1,
  A2 = 2,
  B1 = 3,
  B2 = 4,
  C1 = 5,
  C2 = 6,
}

export enum LevelName {
  A1 = 'A1',
  A2 = 'A2',
  B1 = 'B1',
  B2 = 'B2',
  C1 = 'C1',
  C2 = 'C2',
}

// 2026-06-03: human-readable English level labels shown on the FE Speak screen
// tabs. The DB stores levels as numeric `learning_level.name` ("1".."6") and/or
// the CEFR code in `speak.typeLevel` ("A1".."C2"); neither is a friendly label.
// These are the display names requested by the product (CEFR -> English).
export enum LevelDisplayName {
  A1 = 'Beginner',
  A2 = 'Elementary',
  B1 = 'Intermediate',
  B2 = 'Upper Intermediate',
  C1 = 'Advanced',
  C2 = 'Expert',
}

// Ordered A1 -> C2 so it can be both the FE tab order and an index lookup.
export const LEVEL_DISPLAY_ORDER: readonly LevelDisplayName[] = [
  LevelDisplayName.A1,
  LevelDisplayName.A2,
  LevelDisplayName.B1,
  LevelDisplayName.B2,
  LevelDisplayName.C1,
  LevelDisplayName.C2,
];

const CEFR_ORDER: readonly string[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * Resolve a speak/lesson level to its English display name.
 * Prefers the CEFR code (e.g. `speak.typeLevel` = "B1"); falls back to the
 * numeric `learning_level.name` ("1".."6", where 1 = A1 .. 6 = C2).
 * Returns null when neither yields a known level (e.g. My Vocab folders).
 */
export function resolveLevelDisplayName(
  cefr?: string | null,
  numericName?: string | number | null,
): LevelDisplayName | null {
  const code = (cefr ?? '').trim().toUpperCase();
  let idx = code ? CEFR_ORDER.indexOf(code) : -1;
  if (idx < 0) {
    const n = Number(numericName);
    if (Number.isInteger(n) && n >= 1 && n <= 6) {
      idx = n - 1;
    }
  }
  return idx >= 0 ? LEVEL_DISPLAY_ORDER[idx] : null;
}
