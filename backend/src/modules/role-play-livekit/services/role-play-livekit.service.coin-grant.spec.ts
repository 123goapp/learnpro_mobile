/**
 * Regression: STANDALONE-ROLEPLAY completion coin (+30 non-LEARNING / +10 LEARNING)
 * never persisted for the agent-driven flow.
 *
 * Bug: agent-roleplay writes `history_roleplay_livekit.completionStatus` DIRECTLY
 * via SQL and never calls `.../save-task-done` (where `saveTaskDoneInLesson` holds
 * the grant). So roleplays on the Home LIST (category roleplays, typeLearning
 * !== LEARNING → +30) were never credited. Verified in prod: roleplayId 1104
 * (ROLEPLAY, NOT in any lesson_bundle) completionStatus=true with zero coin rows.
 * The learning-PATH roleplays (in lesson_bundle, LEARNING → +10) are caught by
 * LearningService.getLessonSummaries; this covers the standalone rest.
 *
 * Fix: `getAllDataRoleplay` (read path the app hits when returning to the roleplay
 * Home list) grants idempotently via `applyBySourceOnce` using the SAME key as
 * saveTaskDoneInLesson (`complete_roleplay:${userId}:${roleplayId}`) and the SAME
 * amount rule (LEARNING → default, otherwise 30).
 *
 * Behavioural tests drive `getAllDataRoleplay` and assert the grant call shape;
 * source-scan locks pin the wiring.
 */

import * as fs from 'fs';
import * as path from 'path';
import { RoleplayLivekitService } from './role-play-livekit.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { TypeRoleplayLearning } from '../entities/roleplay.entity';

type RoleplayRow = {
  id: number;
  categoryId: number;
  levelId: number;
  typeLearning: TypeRoleplayLearning | string;
  tasks?: unknown[];
};

type HistoryRow = {
  roleplayId: number;
  completionStatus: boolean | null;
  completionPercentage?: number;
  tasks?: number[];
  progressRoleplay?: unknown[];
  attempt?: number;
};

function buildService(roleplays: RoleplayRow[], histories: HistoryRow[]) {
  const applyBySourceOnce = jest.fn().mockResolvedValue(0);

  const cacheLivekitRoleplayService = {
    getCacheCategoryQuery: jest.fn().mockResolvedValue([{ id: 1, name: 'Travel' }]),
    getOrSetAllRoleplaysByCatIds: jest.fn().mockResolvedValue(roleplays),
  };

  const historyService = {
    getHistoryManyIds: jest.fn().mockResolvedValue(histories),
  };

  const dataSource = {
    getRepository: () => ({
      findOne: jest.fn().mockResolvedValue({ level: 6, currentLevel: 6 }),
    }),
  };

  const coinService = { applyBySourceOnce };

  const service = new RoleplayLivekitService(
    dataSource as never,
    {} as never, // userService
    {} as never, // logger
    cacheLivekitRoleplayService as never,
    historyService as never,
    coinService as never,
    // PRE-EXISTING constructor drift: service thêm 2 dep (cacheInvalidation, eventEmitter) sau khi
    // spec viết → bù stub để spec compile + chạy (coin-grant path không gọi 2 cái này).
    { invalidateLearning: () => Promise.resolve() } as never, // cacheInvalidation
    { emit: () => undefined } as never, // eventEmitter
  );

  return { service, applyBySourceOnce };
}

const USER = 'user-1';

describe('RoleplayLivekitService — agent-flow completion coin grant (Home list hook)', () => {
  it('non-LEARNING standalone (bottom-bar) → STANDALONE_ROLEPLAY_COMPLETED (+30 từ map)', async () => {
    const { service, applyBySourceOnce } = buildService(
      [{ id: 1104, categoryId: 1, levelId: 1, typeLearning: 'ROLEPLAY' }],
      [{ roleplayId: 1104, completionStatus: true, progressRoleplay: [{}] }],
    );

    await service.getAllDataRoleplay({ userId: USER } as never);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      `complete_roleplay:${USER}:1104:a1`,
    );
  });

  it('grants default amount (LEARNING → undefined) for a completed LEARNING roleplay', async () => {
    const { service, applyBySourceOnce } = buildService(
      [{ id: 31, categoryId: 1, levelId: 1, typeLearning: TypeRoleplayLearning.LEARNING }],
      [{ roleplayId: 31, completionStatus: true, progressRoleplay: [{}] }],
    );

    await service.getAllDataRoleplay({ userId: USER } as never);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER}:31:a1`,
    );
  });

  it('does NOT grant when the roleplay is not completed', async () => {
    const { service, applyBySourceOnce } = buildService(
      [{ id: 1104, categoryId: 1, levelId: 1, typeLearning: 'ROLEPLAY' }],
      [{ roleplayId: 1104, completionStatus: false, progressRoleplay: [{}] }],
    );

    await service.getAllDataRoleplay({ userId: USER } as never);

    expect(applyBySourceOnce).not.toHaveBeenCalled();
  });

  it('grants for a RESTARTED roleplay (older completed row shadowed by a newer incomplete one)', async () => {
    // getHistoryManyIds returns ALL rows newest-first. A restart leaves the newest
    // row completionStatus=false; the older row that earned the coin is true. The
    // grant must fire from the "ever completed" set, not the deduped newest row.
    const { service, applyBySourceOnce } = buildService(
      [{ id: 1104, categoryId: 1, levelId: 1, typeLearning: 'ROLEPLAY' }],
      [
        { roleplayId: 1104, completionStatus: false, progressRoleplay: [{}] }, // newest (restart)
        { roleplayId: 1104, completionStatus: true, progressRoleplay: [{}] }, // older (completed)
      ],
    );

    await service.getAllDataRoleplay({ userId: USER } as never);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      `complete_roleplay:${USER}:1104:a1`,
    );
  });

  // Bug 1: resetProgress() bumps history_roleplay_livekit.attempt, so a
  // re-completion produces a NEW idempotency key and re-grants the reward.
  it('scopes the key by the bumped attempt (re-grant after reset)', async () => {
    const { service, applyBySourceOnce } = buildService(
      [{ id: 1104, categoryId: 1, levelId: 1, typeLearning: 'ROLEPLAY' }],
      [{ roleplayId: 1104, completionStatus: true, attempt: 2, progressRoleplay: [{}] }],
    );

    await service.getAllDataRoleplay({ userId: USER } as never);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      `complete_roleplay:${USER}:1104:a2`,
    );
  });

  it('a coin-grant failure does not break the Home list (best-effort)', async () => {
    const { service, applyBySourceOnce } = buildService(
      [{ id: 1104, categoryId: 1, levelId: 1, typeLearning: 'ROLEPLAY' }],
      [{ roleplayId: 1104, completionStatus: true, progressRoleplay: [{}] }],
    );
    applyBySourceOnce.mockRejectedValue(new Error('coin boom'));

    const result = await service.getAllDataRoleplay({ userId: USER } as never);

    expect(result).toBeDefined();
  });
});

describe('RoleplayLivekitService coin grant — source lock', () => {
  const source = fs.readFileSync(path.join(__dirname, 'role-play-livekit.service.ts'), 'utf8');

  it('grants the roleplay completion coin with the shared idempotency key', () => {
    expect(source).toContain('complete_roleplay:${userId}:${roleplayId}:a${attempt}');
    expect(source).toContain('COMPLETE_LESSON_ROLEPLAY'); // nhánh LearnPath
    expect(source).toContain('STANDALONE_ROLEPLAY_COMPLETED'); // nhánh bottom-bar/standalone
  });

  it('uses idempotent applyBySourceOnce (never the unkeyed applyBySource)', () => {
    expect(source).toContain('applyBySourceOnce');
    expect(source).not.toMatch(/this\.coinService\.applyBySource\(/);
  });

  it('mirrors the LEARNING-type reward override (default vs 30)', () => {
    expect(source).toContain('TypeRoleplayLearning.LEARNING');
  });

  it('is wired into the getAllDataRoleplay read path', () => {
    expect(source).toContain(
      'grantRoleplayCompletionCoins(\n      userId,\n      sortedRoleplays,\n      completedRoleplayIds,\n      attemptByRoleplayId,\n    )',
    );
  });
});
