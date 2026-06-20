/**
 * Regression: LEARN (+5) & ROLEPLAY (+10) completion coins never persisted for
 * the agent-driven LEARNING-PATH (Home) flow.
 *
 * Bug: the livekit-agents write lesson completion DIRECTLY to the source tables
 * (`user_progress_history.completionStatus` /
 * `history_roleplay_livekit.completionStatus`) and invalidate Redis themselves —
 * they never call the HTTP endpoints that hold the grants
 * (`POST /agent/next-instruction`, `.../save-task-done`). So for the agent flow
 * the LEARN/ROLEPLAY completion coins were dead code (verified in prod: zero
 * `complete_lesson_learn` / `complete_lesson_roleplay` rows ever). SPEAK works —
 * it is app-driven HTTP.
 *
 * Fix (backend-side, no agent change): `LearningService.getLessonSummaries` is the
 * one backend path the app RELIABLY hits right after completion (iOS calls
 * `GET /learning` on returning Home, and the agent has just invalidated
 * `cache:learning:list:*`). It now grants idempotently via `applyBySourceOnce`
 * using the SAME keys as the app-driven sites:
 *   - LEARN     → `complete_learn:${userId}:${learningLessonId}`   (= user_progress_history.lessonId)
 *   - ROLEPLAY  → `complete_roleplay:${userId}:${roleplayId}`      (= history_roleplay_livekit.roleplayId)
 * so the reward is exactly-once across every entry path. Learning-path roleplays
 * are LEARNING-type → default amount (10); the standalone +30 override stays owned
 * by saveTaskDoneInLesson.
 *
 * Behavioural tests drive the private summary builder (which `GET /learning`
 * funnels through) and assert the grant call shape + keys; source-scan locks pin
 * the wiring so a regression that drops the grant fails the suite.
 */

import * as fs from 'fs';
import * as path from 'path';
import { LearningService } from './learning.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';

type SummaryRow = {
  lessonId: number;
  learningLessonId: number;
  roleplayId: number;
  learningCompletionPercentage: number;
  speakCompletionPercentage: number;
  roleplayCompletionPercentage: number;
  // Bug 1: attempt counters surfaced by the raw query (COALESCE default 1).
  learnAttempt?: number;
  roleplayAttempt?: number;
  allTabsAttempt?: number;
};

function buildService(rows: SummaryRow[]) {
  const applyBySourceOnce = jest.fn().mockResolvedValue(0);

  const dataSource = {
    query: jest.fn().mockResolvedValue(rows),
  };

  const coinService = { applyBySourceOnce };

  const service = new LearningService(
    {} as never, // levelRepository
    {} as never, // learningRepository
    {} as never, // profileRepository
    {} as never, // lessonBundle
    dataSource as never,
    {} as never, // cacheService
    {} as never, // cacheInvalidation
    coinService as never,
  );

  // getLessonSummaries is private; drive it directly for behavioural coverage.
  const getLessonSummaries = (
    service as unknown as {
      getLessonSummaries: (userId: string, lessonIds: number[]) => Promise<unknown>;
    }
  ).getLessonSummaries.bind(service);

  return { getLessonSummaries, applyBySourceOnce };
}

const USER = 'user-1';

describe('LearningService — agent-flow completion coin grant (GET /learning hook)', () => {
  it('grants LEARN once keyed by learningLessonId when learning is 100%', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 1,
        learningLessonId: 1,
        roleplayId: 31,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 0,
      },
    ]);

    await getLessonSummaries(USER, [1]);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      `complete_learn:${USER}:1:a1`,
    );
  });

  it('grants ROLEPLAY once keyed by roleplayId (default amount) when roleplay is 100%', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 7,
        learningLessonId: 5,
        roleplayId: 31,
        learningCompletionPercentage: 0,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 100,
      },
    ]);

    await getLessonSummaries(USER, [7]);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER}:31:a1`,
    );
  });

  it('does NOT grant for partial completion', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 2,
        learningLessonId: 2,
        roleplayId: 40,
        learningCompletionPercentage: 40,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 99,
      },
    ]);

    await getLessonSummaries(USER, [2]);

    expect(applyBySourceOnce).not.toHaveBeenCalled();
  });

  it('uses the bundle learningLessonId (NOT the bundle id) for the LEARN key', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 99, // bundle id differs from learningLessonId
        learningLessonId: 12,
        roleplayId: 50,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 0,
      },
    ]);

    await getLessonSummaries(USER, [99]);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      `complete_learn:${USER}:12:a1`,
    );
  });

  it('a coin-grant failure does not break the lesson listing (best-effort)', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 1,
        learningLessonId: 1,
        roleplayId: 31,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 0,
      },
    ]);
    applyBySourceOnce.mockRejectedValue(new Error('coin boom'));

    const result = await getLessonSummaries(USER, [1]);

    expect(result).toBeDefined();
  });

  // Bug 1: after a reset + re-completion the attempt counter rolls over, so the
  // idempotency key changes and the reward is granted AGAIN (per the product rule
  // "Reset học lại vẫn tính có thưởng coin"). The raw query returns the bumped
  // learnAttempt / roleplayAttempt; the key must carry them.
  it('scopes the LEARN/ROLEPLAY keys by the bumped attempt (re-grant after reset)', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 1,
        learningLessonId: 1,
        roleplayId: 31,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 100,
        learnAttempt: 2,
        roleplayAttempt: 3,
      },
    ]);

    await getLessonSummaries(USER, [1]);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      `complete_learn:${USER}:1:a2`,
    );
    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER}:31:a3`,
    );
  });

  // Bug 2026-06-19: COMPLETE_ALL_TABS (+20) trước chỉ grant ở getOverallResultStream
  // (màn Kết quả tổng) → user xong 3 tab nhưng FE không mở màn đó thì không cộng.
  // Grant thêm ở choke-point Home /learning khi CẢ 3 tab 100%, idempotent CÙNG KEY
  // (`complete_all_tabs:<user>:<bundle>:a<attempt>`) với getOverallResultStream.
  it('grants COMPLETE_ALL_TABS (+20) once keyed by BUNDLE id khi CẢ 3 tab = 100%', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 1, // = bundle id → key
        learningLessonId: 1,
        roleplayId: 31,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 100,
        roleplayCompletionPercentage: 100,
      },
    ]);

    await getLessonSummaries(USER, [1]);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_ALL_TABS,
      `complete_all_tabs:${USER}:1:a1`,
    );
  });

  it('KHÔNG grant COMPLETE_ALL_TABS khi chưa đủ 3 tab (1 tab còn <100)', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 1,
        learningLessonId: 1,
        roleplayId: 31,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 100,
        roleplayCompletionPercentage: 0, // roleplay chưa xong
      },
    ]);

    await getLessonSummaries(USER, [1]);

    // LEARN/SPEAK có thể được grant, nhưng ALL_TABS thì KHÔNG (roleplay <100).
    expect(applyBySourceOnce).not.toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_ALL_TABS,
      `complete_all_tabs:${USER}:1:a1`,
    );
  });

  it('scopes ALL_TABS key by allTabsAttempt (re-grant sau full reset)', async () => {
    const { getLessonSummaries, applyBySourceOnce } = buildService([
      {
        lessonId: 5,
        learningLessonId: 5,
        roleplayId: 35,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 100,
        roleplayCompletionPercentage: 100,
        allTabsAttempt: 2,
      },
    ]);

    await getLessonSummaries(USER, [5]);

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      USER,
      CoinTransactionSource.COMPLETE_ALL_TABS,
      `complete_all_tabs:${USER}:5:a2`,
    );
  });
});

describe('LearningService coin grant — source lock', () => {
  const source = fs.readFileSync(path.join(__dirname, 'learning.service.ts'), 'utf8');

  it('grants LEARN, ROLEPLAY and ALL_TABS completion coins with the shared idempotency keys', () => {
    expect(source).toContain('complete_learn:${userId}:${learningLessonId}:a${learnAttempt}');
    expect(source).toContain('complete_roleplay:${userId}:${roleplayId}:a${roleplayAttempt}');
    // Bug 2026-06-19: ALL_TABS grant ở Home choke-point, cùng key getOverallResultStream.
    expect(source).toContain('complete_all_tabs:${userId}:${bundleId}:a${allTabsAttempt}');
    expect(source).toContain('COMPLETE_LESSON_LEARN');
    expect(source).toContain('COMPLETE_LESSON_ROLEPLAY');
    expect(source).toContain('COMPLETE_ALL_TABS');
  });

  it('uses idempotent applyBySourceOnce (never the unkeyed applyBySource)', () => {
    expect(source).toContain('applyBySourceOnce');
    expect(source).not.toMatch(/this\.coinService\.applyBySource\(/);
  });

  it('is wired into the getLessonSummaries read path (the GET /learning hook)', () => {
    expect(source).toContain('grantCompletionCoinsFromSummaries(userId, rows)');
  });
});
