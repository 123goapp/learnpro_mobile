/**
 * Regression lock for the 2026-06-03 "Speak screen only shows the 'Tổng' tab" fix.
 *
 * The FE Speak screen builds its level tabs from the backend `goals` array and
 * buckets each speak into a tab by matching the speak's `levelName`. The DB stores
 * levels as numeric `learning_level.name` ("1".."6") and the CEFR code in
 * `speak.typeLevel` ("A1".."C2"). The backend used to return the raw numeric name
 * as `levelName`, which matched no CEFR tab, so every speak fell into "Tổng".
 *
 * The fix resolves both the per-speak `levelName` and the FE tab order to the
 * product's English display labels (Beginner..Expert) via
 * `resolveLevelDisplayName` / `LEVEL_DISPLAY_ORDER`. These locks fail if a future
 * change reverts to CEFR codes / numeric names or breaks the numeric<->CEFR map.
 */
import {
  LevelDisplayName,
  LEVEL_DISPLAY_ORDER,
  resolveLevelDisplayName,
} from './level.enum';

describe('Level English display names (2026-06-03 Speak filter fix)', () => {
  it('exposes the six English labels in A1->C2 order', () => {
    expect(LEVEL_DISPLAY_ORDER).toEqual([
      'Beginner',
      'Elementary',
      'Intermediate',
      'Upper Intermediate',
      'Advanced',
      'Expert',
    ]);
  });

  it('maps every CEFR code to its English label', () => {
    expect(resolveLevelDisplayName('A1')).toBe(LevelDisplayName.A1);
    expect(resolveLevelDisplayName('A2')).toBe(LevelDisplayName.A2);
    expect(resolveLevelDisplayName('B1')).toBe(LevelDisplayName.B1);
    expect(resolveLevelDisplayName('B2')).toBe(LevelDisplayName.B2);
    expect(resolveLevelDisplayName('C1')).toBe(LevelDisplayName.C1);
    expect(resolveLevelDisplayName('C2')).toBe(LevelDisplayName.C2);
  });

  it('is case/whitespace tolerant on the CEFR code', () => {
    expect(resolveLevelDisplayName(' b1 ')).toBe('Intermediate');
    expect(resolveLevelDisplayName('c2')).toBe('Expert');
  });

  it('falls back to the numeric learning_level.name ("1".."6") when no CEFR', () => {
    // 1 = A1 .. 6 = C2 — the actual DB encoding of learning_level.name.
    expect(resolveLevelDisplayName(null, '1')).toBe('Beginner');
    expect(resolveLevelDisplayName(null, '2')).toBe('Elementary');
    expect(resolveLevelDisplayName(null, '3')).toBe('Intermediate');
    expect(resolveLevelDisplayName(null, '4')).toBe('Upper Intermediate');
    expect(resolveLevelDisplayName(null, '5')).toBe('Advanced');
    expect(resolveLevelDisplayName(null, 6)).toBe('Expert');
  });

  it('prefers the CEFR code over the numeric fallback', () => {
    // CEFR "A1" wins even if a (hypothetically inconsistent) numeric says C2.
    expect(resolveLevelDisplayName('A1', '6')).toBe('Beginner');
  });

  it('returns null for unknown / empty levels (e.g. My Vocab folders)', () => {
    expect(resolveLevelDisplayName(null, null)).toBeNull();
    expect(resolveLevelDisplayName('', '')).toBeNull();
    expect(resolveLevelDisplayName('ZZ', '0')).toBeNull();
    expect(resolveLevelDisplayName(null, '7')).toBeNull();
  });

  it('never emits raw CEFR codes or numeric strings as a display label', () => {
    for (const label of LEVEL_DISPLAY_ORDER) {
      expect(label).not.toMatch(/^[ABC][12]$/);
      expect(label).not.toMatch(/^\d+$/);
    }
  });
});
