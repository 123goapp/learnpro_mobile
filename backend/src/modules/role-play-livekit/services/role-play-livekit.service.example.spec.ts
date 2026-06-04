import { RoleplayLivekitService } from './role-play-livekit.service';
import { convertCsvToRoleplayJson } from '@share/utils/export-json.roleplay.util';
import * as fs from 'fs';

/**
 * Regression test for Bug 2 (2026-06-04): standalone RolePlay task-detail
 * "Ví dụ" (Example) stuck loading forever, never returns.
 *
 * Root cause: the per-task `example` is a real nullable column on RoleplayTask
 * and IS parsed from the source CSV ("Example (Task N)") by
 * export-json.roleplay.util#convertCsvToRoleplayJson. BUT the importer
 * (seeding-roleplay.service#importFromJson) created the persisted task with only
 * { roleplayId, taskOrder, title, content } — it DROPPED `example`. So every
 * standalone roleplay task was written with example = NULL, and the read paths
 * (getAllDataRoleplay / getLessonDetail) returned example: null. The FE task
 * detail then spun forever waiting on a value that never came.
 *
 * Fix (ADD-only, FE-impact=0):
 *  - importFromJson now persists `example: t.example ?? ''`.
 *  - getAllDataRoleplay + getLessonDetail coalesce `example` to '' on read, so
 *    even legacy rows (imported before the fix, example = NULL) return a
 *    non-null string and the FE never hangs.
 *
 * These tests FAIL on the buggy code (example would be null/undefined) and PASS
 * after the fix.
 */
describe('RolePlay Bug 2 — per-task example is delivered, never null', () => {
  describe('read path: getAllDataRoleplay coalesces example to a non-null string', () => {
    const ROLEPLAY_ID = 31;
    const CATEGORY_ID = 7;

    function buildService(taskExamples: Array<string | null | undefined>) {
      const categories = [{ id: CATEGORY_ID, name: 'Daily Conversation' }];
      const roleplays = [
        {
          id: ROLEPLAY_ID,
          categoryId: CATEGORY_ID,
          levelId: 1,
          tasks: taskExamples.map((example, i) => ({
            taskOrder: i + 1,
            content: `Task ${i + 1}`,
            example,
          })),
        },
      ];

      const cacheLivekitRoleplayService = {
        getCacheCategoryQuery: jest.fn().mockResolvedValue(categories),
        getOrSetAllRoleplaysByCatIds: jest.fn().mockResolvedValue(roleplays),
      } as any;

      const historyService = {
        getHistoryManyIds: jest.fn().mockResolvedValue([]),
      } as any;

      const dataSource = {
        getRepository: jest.fn().mockReturnValue({
          findOne: jest.fn().mockResolvedValue({ userId: 'u1', level: 1, currentLevel: 1 }),
        }),
      } as any;

      return new RoleplayLivekitService(
        dataSource,
        {} as any,
        { log: jest.fn() } as any,
        cacheLivekitRoleplayService,
        historyService,
        { applyBySourceOnce: jest.fn().mockResolvedValue(0) } as any,
      );
    }

    function getTasks(result: any) {
      const category = (result as any[]).find((c) => c.id === CATEGORY_ID);
      return category.roleplays.find((r: any) => r.id === ROLEPLAY_ID).tasks;
    }

    it('returns a non-null string example even when the DB column is null (legacy rows)', async () => {
      const service = buildService([null, undefined, null]);
      const result = await service.getAllDataRoleplay({ userId: 'u1' });
      const tasks = getTasks(result);

      expect(tasks).toHaveLength(3);
      for (const task of tasks) {
        expect(task.example).toBeDefined();
        expect(task.example).not.toBeNull();
        expect(task.example).toBe('');
      }
    });

    it('passes through a populated example unchanged', async () => {
      const service = buildService(['My name is ___. Example: My name is Linh.']);
      const result = await service.getAllDataRoleplay({ userId: 'u1' });
      const tasks = getTasks(result);

      expect(tasks[0].example).toBe('My name is ___. Example: My name is Linh.');
    });
  });

  describe('read path: getLessonDetail coalesces example to a non-null string', () => {
    function buildService(detail: any) {
      const cacheLivekitRoleplayService = {
        getCacheRoleplayDetailLesson: jest.fn().mockResolvedValue(detail),
      } as any;

      return new RoleplayLivekitService(
        {} as any,
        {} as any,
        { log: jest.fn() } as any,
        cacheLivekitRoleplayService,
        {} as any,
        { applyBySourceOnce: jest.fn().mockResolvedValue(0) } as any,
      );
    }

    it('never returns a null example for a lesson task', async () => {
      const service = buildService({
        id: 5,
        name: 'Ordering coffee',
        tasks: [
          { taskOrder: 1, content: 'Greet the barista', example: null },
          { taskOrder: 2, content: 'Order a drink', example: 'I would like a latte, please.' },
        ],
      });

      const result = await service.getLessonDetail(5);

      expect(result).not.toBeNull();
      expect(result!.tasks).toHaveLength(2);
      expect(result!.tasks[0].example).toBe('');
      expect(result!.tasks[1].example).toBe('I would like a latte, please.');
    });
  });

  describe('source path: CSV converter preserves the per-task example', () => {
    it('maps "Example (Task N)" columns onto task.example so the importer can persist them', () => {
      const csv = [
        'Goal,Room Name,Scenario,AI Persona,Level,Subtheme,Key Vocabulary,Task 1,Example (Task 1),Task 2,Example (Task 2),Task 3,Example (Task 3)',
        'Daily,Cafe,Order coffee,Barista,A1,Food,"coffee, latte",Greet the barista,"Hi, good morning!",Order a drink,"I would like a latte.",Say thanks,"Thank you!"',
      ].join('\n');

      const tmp = `/tmp/bug2-roleplay-${Date.now()}.csv`;
      fs.writeFileSync(tmp, csv, 'utf-8');
      try {
        const categories = convertCsvToRoleplayJson(tmp);
        const tasks = (categories[0] as any).roleplays[0].tasks;

        expect(tasks).toHaveLength(3);
        expect(tasks[0].example).toBe('Hi, good morning!');
        expect(tasks[1].example).toBe('I would like a latte.');
        expect(tasks[2].example).toBe('Thank you!');
      } finally {
        fs.unlinkSync(tmp);
      }
    });
  });
});
