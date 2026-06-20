/**
 * Regression: COMPLETE_ALL_TABS (+20) over-grant on the Overall result screen.
 *
 * Bug: `getOverallResultStream` granted +20 via the UNKEYED `applyBySource` every
 * time the Overall result screen was (re)opened at completionPercentage === 100,
 * so the balance drifted +20 on each open/close/re-open.
 *
 * Fix (product rule "Option 1 + re-grant after reset"): grant via the idempotent
 * `applyBySourceOnce`, keyed by the bundle's current completion `attempt`
 * (`complete_all_tabs:<user>:<bundle>:a<attempt>`). Re-opening within an attempt
 * is exactly-once; a full lesson reset bumps `attempt` so finishing all 3 tabs
 * again earns a fresh +20.
 *
 * Behavioural test on the grant call site + source-scan locks on the attempt
 * bump in resetLesson and the keyed-once call shape. The behavioural assertions
 * FAIL against the old code (which called applyBySource without a key).
 */

import * as fs from 'fs';
import * as path from 'path';
import { LessonsService } from './lessons.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';

function buildService(overrides: {
  coinService: unknown;
  lessonSummaryRepo: unknown;
  openaiService: unknown;
}): LessonsService {
  const logger = { error: jest.fn(), log: jest.fn() };
  return new LessonsService(
    {} as never, // bundleRepo
    {} as never, // evalRepo
    {} as never, // learningHistoryRepo
    overrides.lessonSummaryRepo as never, // lessonSummaryRepo
    {} as never, // roleplayHistoryRepo
    {} as never, // speakRepo
    {} as never, // roleplayRepo
    {} as never, // cacheService
    overrides.openaiService as never, // openaiService
    logger as never, // logger
    {} as never, // evaluationHistoryService
    {} as never, // evaluationService
    {} as never, // chatRoleplayLivekitService
    {} as never, // speakProgressService
    {} as never, // historiesLearningPathService
    {} as never, // cacheInvalidation
    {} as never, // cacheLockService
    overrides.coinService as never, // coinService
    {} as never, // streakService
    {} as never, // eventEmitter
  );
}

function fullResult(completionPercentage: number) {
  return {
    completionPercentage,
    averageTabScore: 0,
    averageSkillScores: [],
    previousAverageTabScore: null,
    previousSkillScores: null,
    deltaAverageTabScore: null,
    deltaSkillScores: null,
    tabAverages: [],
    totalVocabularyCompleted: 0,
    totalTasksCompleted: 0,
  };
}

describe('LessonsService — COMPLETE_ALL_TABS over-grant fix', () => {
  it('grants +20 once per attempt via applyBySourceOnce keyed by attempt (not unkeyed applyBySource)', async () => {
    const coinService = {
      applyBySource: jest.fn(),
      applyBySourceOnce: jest.fn().mockResolvedValue({ balance: 0, rank: 0 }),
    };
    const lessonSummaryRepo = { findOne: jest.fn().mockResolvedValue({ attempt: 3 }) };
    const openaiService = { streamPrompt: jest.fn().mockResolvedValue('') };

    const service = buildService({ coinService, lessonSummaryRepo, openaiService });
    jest.spyOn(service, 'getOverallResult').mockResolvedValue(fullResult(100) as never);

    const stream = {
      onEvaluation: jest.fn(),
      onCommentToken: jest.fn(),
      onCommentDone: jest.fn(),
    };

    await service.getOverallResultStream(5, 'u', stream);

    expect(lessonSummaryRepo.findOne).toHaveBeenCalledWith({
      where: { userId: 'u', lessonId: 5 },
    });
    expect(coinService.applyBySourceOnce).toHaveBeenCalledWith(
      'u',
      CoinTransactionSource.COMPLETE_ALL_TABS,
      'complete_all_tabs:u:5:a3',
    );
    // The unkeyed grant path must be gone (that was the over-grant bug).
    expect(coinService.applyBySource).not.toHaveBeenCalled();
  });

  it('defaults attempt to 1 when no summary row is found', async () => {
    const coinService = {
      applyBySource: jest.fn(),
      applyBySourceOnce: jest.fn().mockResolvedValue({ balance: 0, rank: 0 }),
    };
    const lessonSummaryRepo = { findOne: jest.fn().mockResolvedValue(null) };
    const openaiService = { streamPrompt: jest.fn().mockResolvedValue('') };

    const service = buildService({ coinService, lessonSummaryRepo, openaiService });
    jest.spyOn(service, 'getOverallResult').mockResolvedValue(fullResult(100) as never);

    await service.getOverallResultStream(7, 'abc', {
      onEvaluation: jest.fn(),
      onCommentToken: jest.fn(),
      onCommentDone: jest.fn(),
    });

    expect(coinService.applyBySourceOnce).toHaveBeenCalledWith(
      'abc',
      CoinTransactionSource.COMPLETE_ALL_TABS,
      'complete_all_tabs:abc:7:a1',
    );
  });

  it('does NOT grant when the lesson is not 100% complete', async () => {
    const coinService = {
      applyBySource: jest.fn(),
      applyBySourceOnce: jest.fn().mockResolvedValue({ balance: 0, rank: 0 }),
    };
    const lessonSummaryRepo = { findOne: jest.fn() };
    const openaiService = { streamPrompt: jest.fn().mockResolvedValue('') };

    const service = buildService({ coinService, lessonSummaryRepo, openaiService });
    jest.spyOn(service, 'getOverallResult').mockResolvedValue(fullResult(60) as never);

    await service.getOverallResultStream(1, 'u', {
      onEvaluation: jest.fn(),
      onCommentToken: jest.fn(),
      onCommentDone: jest.fn(),
    });

    expect(coinService.applyBySourceOnce).not.toHaveBeenCalled();
    expect(coinService.applyBySource).not.toHaveBeenCalled();
  });
});

describe('LessonsService — attempt bump on reset (source lock)', () => {
  const source = fs.readFileSync(path.join(__dirname, 'lessons.service.ts'), 'utf8');

  it('resetLesson increments the bundle attempt counter', () => {
    expect(source).toMatch(/historiesLessonBundle\.attempt\s*=\s*\(historiesLessonBundle\.attempt\s*\?\?\s*1\)\s*\+\s*1/);
  });

  it('ALL_TABS grant uses applyBySourceOnce with an attempt-scoped key', () => {
    expect(source).toContain('`complete_all_tabs:${userId}:${lessonBundleId}:a${attempt}`');
    expect(source).toMatch(/applyBySourceOnce\(\s*userId,\s*CoinTransactionSource\.COMPLETE_ALL_TABS/);
  });
});
