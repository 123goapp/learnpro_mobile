/**
 * Regression lock for the 2026-06-03 "Speak screen can't filter by Level — every
 * lesson lands in 'Tổng', other tabs empty" fix.
 *
 * Root cause: the iOS Speak screen buckets each lesson into a filter tab by
 * matching the lesson's `typeGoal` against a `goals[]` entry
 * (SpeakService.swift: `categoryId: $0.typeGoal`). It does NOT read `levelName`.
 * The backend used to return `goals` = levels but each lesson's `typeGoal` = its
 * theme ("Career & Work"...), so the level/theme tabs matched nothing.
 *
 * Product decision: filter by LEVEL. So SPEAK lessons must bucket by their English
 * level label (Beginner..Expert) and `goals` must list the levels in use. These
 * locks fail if a future change reverts `typeGoal` to the raw theme or stops
 * filtering `goals` to present levels.
 */
import { TypeSpeak, TypeGoalSpeak } from '../entities/speak.entity';
import { resolveSpeakGoalBucket, buildSpeakGoals } from './speak-level-goal.util';

describe('Speak level-goal bucketing (2026-06-03 filter-by-Level fix)', () => {
  describe('resolveSpeakGoalBucket', () => {
    it('buckets a SPEAK lesson by its CEFR level -> English label', () => {
      expect(
        resolveSpeakGoalBucket({
          typeLearning: TypeSpeak.SPEAK,
          typeLevel: 'B1',
          fallbackTypeGoal: 'Career & Work',
        }),
      ).toBe('Intermediate');
    });

    it('buckets a SPEAK lesson by numeric learning_level.name when no CEFR', () => {
      // 1=A1=Beginner .. 6=C2=Expert
      expect(
        resolveSpeakGoalBucket({
          typeLearning: TypeSpeak.SPEAK,
          typeLevel: null,
          numericLevelName: '2',
          fallbackTypeGoal: 'Daily Conversation',
        }),
      ).toBe('Elementary');
    });

    it('does NOT return the raw theme typeGoal for a resolvable SPEAK lesson', () => {
      const bucket = resolveSpeakGoalBucket({
        typeLearning: TypeSpeak.SPEAK,
        typeLevel: 'C1',
        fallbackTypeGoal: 'Career & Work',
      });
      expect(bucket).toBe('Advanced');
      expect(bucket).not.toBe('Career & Work');
    });

    it('keeps My Vocab folders in their own bucket', () => {
      expect(
        resolveSpeakGoalBucket({
          typeLearning: TypeSpeak.FOLDER,
          typeLevel: null,
          fallbackTypeGoal: TypeGoalSpeak.My_Vocab,
        }),
      ).toBe(TypeGoalSpeak.My_Vocab);
    });

    it('defaults a folder with no typeGoal to My Vocab', () => {
      expect(
        resolveSpeakGoalBucket({ typeLearning: TypeSpeak.FOLDER }),
      ).toBe('My Vocab');
    });

    it('falls back to the original theme if a SPEAK level cannot be resolved', () => {
      expect(
        resolveSpeakGoalBucket({
          typeLearning: TypeSpeak.SPEAK,
          typeLevel: null,
          numericLevelName: null,
          fallbackTypeGoal: 'Career & Work',
        }),
      ).toBe('Career & Work');
    });
  });

  describe('buildSpeakGoals', () => {
    it('emits My Vocab first, then ONLY the levels present, in A1->C2 order', () => {
      // Buckets in use, deliberately out of order + duplicated + with a folder.
      const buckets = [
        'Intermediate',
        'My Vocab',
        'Beginner',
        'Intermediate',
        'Advanced',
        'Elementary',
      ];
      expect(buildSpeakGoals(buckets)).toEqual([
        'My Vocab',
        'Beginner',
        'Elementary',
        'Intermediate',
        'Advanced',
      ]);
    });

    it('omits levels with no lessons (no dead/empty tabs)', () => {
      const goals = buildSpeakGoals(['Beginner', 'Elementary']);
      expect(goals).toEqual(['My Vocab', 'Beginner', 'Elementary']);
      expect(goals).not.toContain('Expert'); // C2 has no lessons -> no tab
      expect(goals).not.toContain('Advanced');
    });

    it('never emits raw CEFR codes or theme names as level tabs', () => {
      const goals = buildSpeakGoals(['Beginner', 'Career & Work', 'B1']);
      // Only My Vocab + Beginner survive; theme + CEFR are not level labels.
      expect(goals).toEqual(['My Vocab', 'Beginner']);
      expect(goals).not.toContain('Career & Work');
      expect(goals).not.toContain('B1');
    });

    it('always includes My Vocab even when no level lessons exist', () => {
      expect(buildSpeakGoals([])).toEqual(['My Vocab']);
    });
  });
});
