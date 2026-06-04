/**
 * Regression: LEARN (+5) & ROLEPLAY (+10/+30) completion coins never persisted
 * for the agent-driven flow.
 *
 * Bug: the livekit-agents (agent-learnpath / agent-roleplay) write lesson
 * completion DIRECTLY to the source tables (`user_progress_history.completionStatus`
 * / `history_roleplay_livekit.completionStatus`) and never call the HTTP endpoints
 * that hold the coin grants (`POST /agent/next-instruction`, `.../save-task-done`).
 * So for the agent flow the LEARN/ROLEPLAY completion coins were dead code and the
 * balance was never credited. (SPEAK works — it is app-driven HTTP.)
 *
 * Fix (backend-side, no agent change): `LessonHistoryService.computeSummary` is the
 * one backend path that reliably OBSERVES the agent-written completion (recomputes
 * on cache-miss; the agents invalidate the lesson_history cache right after
 * writing). It now grants idempotently via `applyBySourceOnce` using the SAME keys
 * as the app-driven sites (`complete_learn:` / `complete_roleplay:`), so the reward
 * is exactly-once across every entry path. ROLEPLAY amount mirrors
 * saveTaskDoneInLesson(): LEARNING-type keeps default (10), otherwise overrides 30.
 *
 * Behavioural tests drive the public sync entrypoints (which funnel through
 * computeSummary) and assert the grant call shape; source-scan locks pin the
 * wiring so a regression that drops the grant fails the suite.
 */

import * as fs from 'fs';
import * as path from 'path';
import { LessonHistoryService } from './lesson-history.service';
import { UserProgressHistory } from '../entities/history-progress-learning.entity';
import { ProgressSpeak } from '@modules/speaks/entities/progress-speak.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { RoleplayTask } from '@modules/role-play-livekit/entities/task-roleplay.entity';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { TypeRoleplayLearning } from '@modules/role-play-livekit/entities/roleplay.entity';

type Rows = {
  learning?: Partial<UserProgressHistory> | null;
  speak?: Partial<ProgressSpeak> | null;
  roleplay?: Partial<HistoryRoleplayLivekit> | null;
  taskCount?: number;
  // Bug 1: lesson_history_summary.learnAttempt surfaced for the LEARN coin key.
  summaryLearnAttempt?: number;
};

function buildService(rows: Rows) {
  const applyBySourceOnce = jest.fn().mockResolvedValue(0);

  const dataSource = {
    getRepository: (entity: unknown) => {
      if (entity === UserProgressHistory) {
        return { findOne: jest.fn().mockResolvedValue(rows.learning ?? null) };
      }
      if (entity === ProgressSpeak) {
        return { findOne: jest.fn().mockResolvedValue(rows.speak ?? null) };
      }
      if (entity === HistoryRoleplayLivekit) {
        return { findOne: jest.fn().mockResolvedValue(rows.roleplay ?? null) };
      }
      if (entity === RoleplayTask) {
        return { count: jest.fn().mockResolvedValue(rows.taskCount ?? 0) };
      }
      return {};
    },
  };

  const summaryRepo = {
    findOne: jest
      .fn()
      .mockResolvedValue(
        rows.summaryLearnAttempt != null ? { learnAttempt: rows.summaryLearnAttempt } : null,
      ),
    create: jest.fn((x: unknown) => x),
    save: jest.fn(async (x: unknown) => x),
  };

  const cacheService = {
    remember: jest.fn(async (_k: string, _ttl: number, fn: () => Promise<unknown>) => fn()),
    getCacheStep: jest.fn().mockResolvedValue(null),
  };

  const cacheInvalidation = {
    invalidateLessonHistory: jest.fn().mockResolvedValue(undefined),
    invalidateLearning: jest.fn().mockResolvedValue(undefined),
  };

  const coinService = { applyBySourceOnce };

  const service = new LessonHistoryService(
    dataSource as never,
    summaryRepo as never,
    cacheService as never,
    cacheInvalidation as never,
    coinService as never,
  );

  return { service, applyBySourceOnce };
}

const USER = 'user-1';
const LESSON = 42;
// Distinct from LESSON to prove the ROLEPLAY key is scoped by roleplayId (not lessonId).
const ROLEPLAY_ID = 99;

describe('LessonHistoryService — agent-flow completion coin grant', () => {
  it('grants ROLEPLAY (+10 default) once when completionStatus is true (LEARNING type)', async () => {
    const { service, applyBySourceOnce } = buildService({
      roleplay: {
        roleplayId: ROLEPLAY_ID,
        completionStatus: true,
        tasks: [1, 2, 3],
        roleplay: { typeLearning: TypeRoleplayLearning.LEARNING } as never,
      },
      taskCount: 3,
    });

    await service.syncFromRoleplay(USER, LESSON);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER}:${ROLEPLAY_ID}:a1`,
      undefined,
    );
  });

  it('overrides ROLEPLAY reward to 30 for non-LEARNING roleplay type', async () => {
    const { service, applyBySourceOnce } = buildService({
      roleplay: {
        roleplayId: ROLEPLAY_ID,
        completionStatus: true,
        tasks: [1, 2, 3],
        roleplay: { typeLearning: 'PRACTICE' } as never,
      },
      taskCount: 3,
    });

    await service.syncFromRoleplay(USER, LESSON);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER}:${ROLEPLAY_ID}:a1`,
      30,
    );
  });

  it('does NOT grant ROLEPLAY when completionStatus is not true', async () => {
    const { service, applyBySourceOnce } = buildService({
      roleplay: {
        completionStatus: false,
        tasks: [1],
        roleplay: { typeLearning: TypeRoleplayLearning.LEARNING } as never,
      },
      taskCount: 3,
    });

    await service.syncFromRoleplay(USER, LESSON);

    expect(applyBySourceOnce).not.toHaveBeenCalled();
  });

  it('grants LEARN (+5) once when learning completionStatus is true', async () => {
    const { service, applyBySourceOnce } = buildService({
      learning: { completionStatus: true, completionPercentage: 100, userLearningLessonProgressHistory: [] },
    });

    await service.syncFromLearning(USER, LESSON);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      `complete_learn:${USER}:${LESSON}:a1`,
    );
  });

  it('does NOT grant LEARN when learning is not complete', async () => {
    const { service, applyBySourceOnce } = buildService({
      learning: { completionStatus: false, completionPercentage: 40, userLearningLessonProgressHistory: [] },
    });

    await service.syncFromLearning(USER, LESSON);

    expect(applyBySourceOnce).not.toHaveBeenCalled();
  });

  it('a coin-grant failure does not break summary computation (best-effort)', async () => {
    const { service, applyBySourceOnce } = buildService({
      roleplay: {
        completionStatus: true,
        tasks: [1, 2, 3],
        roleplay: { typeLearning: TypeRoleplayLearning.LEARNING } as never,
      },
      taskCount: 3,
    });
    applyBySourceOnce.mockRejectedValue(new Error('coin boom'));

    const result = await service.syncFromRoleplay(USER, LESSON);

    expect(result).toBeDefined();
  });

  // Bug 1: a reset bumps lesson_history_summary.learnAttempt and
  // history_roleplay_livekit.attempt, rolling over the idempotency keys so a
  // re-completion re-grants the reward.
  it('scopes the LEARN key by the bumped lesson_history_summary.learnAttempt', async () => {
    const { service, applyBySourceOnce } = buildService({
      learning: {
        completionStatus: true,
        completionPercentage: 100,
        userLearningLessonProgressHistory: [],
      },
      summaryLearnAttempt: 2,
    });

    await service.syncFromLearning(USER, LESSON);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      `complete_learn:${USER}:${LESSON}:a2`,
    );
  });

  it('scopes the ROLEPLAY key by the bumped history_roleplay_livekit.attempt', async () => {
    const { service, applyBySourceOnce } = buildService({
      roleplay: {
        roleplayId: ROLEPLAY_ID,
        attempt: 4,
        completionStatus: true,
        tasks: [1, 2, 3],
        roleplay: { typeLearning: TypeRoleplayLearning.LEARNING } as never,
      },
      taskCount: 3,
    });

    await service.syncFromRoleplay(USER, LESSON);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER}:${ROLEPLAY_ID}:a4`,
      undefined,
    );
  });
});

describe('LessonHistoryService coin grant — source lock', () => {
  const source = fs.readFileSync(path.join(__dirname, 'lesson-history.service.ts'), 'utf8');

  it('grants both LEARN and ROLEPLAY completion coins with the shared idempotency keys', () => {
    expect(source).toContain('complete_learn:${userId}:${lessonId}:a${learnAttempt}');
    expect(source).toContain('complete_roleplay:${userId}:${roleplayHistory.roleplayId}:a${roleplayAttempt}');
    expect(source).toContain('COMPLETE_LESSON_LEARN');
    expect(source).toContain('COMPLETE_LESSON_ROLEPLAY');
  });

  it('uses idempotent applyBySourceOnce (never the unkeyed applyBySource)', () => {
    expect(source).toContain('applyBySourceOnce');
    expect(source).not.toMatch(/this\.coinService\.applyBySource\(/);
  });

  it('mirrors the LEARNING-type reward override (default vs 30)', () => {
    expect(source).toContain('TypeRoleplayLearning.LEARNING');
  });

  it('loads the roleplay relation so typeLearning is available', () => {
    expect(source).toContain("relations: ['roleplay']");
  });
});
