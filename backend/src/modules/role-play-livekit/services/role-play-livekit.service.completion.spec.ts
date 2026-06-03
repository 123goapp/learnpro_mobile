import { RoleplayLivekitService } from './role-play-livekit.service';

/**
 * Regression test for bug (2026-06-03): "RolePlay completion not reliably
 * recorded on Home".
 *
 * Symptom: a learner finishes all 3 roleplay tasks (history.completionStatus =
 * true in DB), but back on Home the roleplay shows "not completed" / 0% — until
 * they re-enter and leave again (which wipes the progress rows) and it finally
 * flips to completed.
 *
 * Root cause: getAllDataRoleplay forced `completionStatus: false` whenever the
 * history had ANY progress_roleplay_livekit child rows (`hasChatProgress`). But
 * a genuinely completed session ALWAYS leaves those rows behind (the agent
 * persists every user/AI turn), so the home read clobbered completionStatus=true
 * back to false.
 *
 * These tests build the real service with mocked deps and call the real
 * getAllDataRoleplay. They FAIL on the buggy logic and PASS after the fix.
 */
describe('RoleplayLivekitService.getAllDataRoleplay — completion precedence', () => {
  const ROLEPLAY_ID = 31;
  const CATEGORY_ID = 7;

  function buildService(history: any) {
    const categories = [{ id: CATEGORY_ID, name: 'Daily Conversation' }];
    const roleplays = [
      {
        id: ROLEPLAY_ID,
        categoryId: CATEGORY_ID,
        levelId: 1, // <= maxLevel so it is gated as visible
        tasks: [
          { taskOrder: 1 },
          { taskOrder: 2 },
          { taskOrder: 3 },
        ],
      },
    ];

    const cacheLivekitRoleplayService = {
      getCacheCategoryQuery: jest.fn().mockResolvedValue(categories),
      getOrSetAllRoleplaysByCatIds: jest.fn().mockResolvedValue(roleplays),
    } as any;

    const historyService = {
      getHistoryManyIds: jest.fn().mockResolvedValue([history]),
    } as any;

    // profileRepo().findOne → level 1 user
    const dataSource = {
      getRepository: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue({ userId: 'u1', level: 1, currentLevel: 1 }),
      }),
    } as any;

    const service = new RoleplayLivekitService(
      dataSource,
      {} as any, // userService
      { log: jest.fn() } as any, // logger
      cacheLivekitRoleplayService,
      historyService,
    );
    return service;
  }

  function getRoleplay(result: any) {
    const category = (result as any[]).find((c) => c.id === CATEGORY_ID);
    return category.roleplays.find((r: any) => r.id === ROLEPLAY_ID);
  }

  it('keeps completionStatus=true for a completed session that still has chat-progress rows', async () => {
    // Completed: 3/3 tasks done, 100%, AND it has progress rows (a real
    // completed session always does — the agent persisted the turns).
    const history = {
      roleplayId: ROLEPLAY_ID,
      completionStatus: true,
      completionPercentage: 100,
      tasks: [1, 2, 3],
      progressRoleplay: [{ id: 101 }, { id: 102 }, { id: 103 }],
    };

    const service = buildService(history);
    const result = await service.getAllDataRoleplay({ userId: 'u1' });
    const rp = getRoleplay(result);

    expect(rp.completionStatus).toBe(true);
    expect(rp.completionPercentage).toBe(100);
    expect(rp.tasks.map((t: any) => t.statusTask)).toEqual([true, true, true]);
  });

  it('still reports false (in progress) for an unfinished session with chat-progress rows', async () => {
    const history = {
      roleplayId: ROLEPLAY_ID,
      completionStatus: false,
      completionPercentage: 33,
      tasks: [1],
      progressRoleplay: [{ id: 201 }, { id: 202 }],
    };

    const service = buildService(history);
    const result = await service.getAllDataRoleplay({ userId: 'u1' });
    const rp = getRoleplay(result);

    expect(rp.completionStatus).toBe(false);
    expect(rp.tasks.map((t: any) => t.statusTask)).toEqual([true, false, false]);
  });

  it('defaults to false (visible, not started) for a fresh in-scope roleplay with no history', async () => {
    const history = {
      roleplayId: ROLEPLAY_ID,
      completionStatus: null,
      completionPercentage: 0,
      tasks: [],
      progressRoleplay: [],
    };

    const service = buildService(history);
    const result = await service.getAllDataRoleplay({ userId: 'u1' });
    const rp = getRoleplay(result);

    // No completion, no chat-progress → falls back to history.completionStatus
    // (null) which the level-gating ternary surfaces as false (in-scope, unstarted).
    expect(rp.completionStatus).toBe(false);
    expect(rp.completionPercentage).toBe(0);
  });
});
