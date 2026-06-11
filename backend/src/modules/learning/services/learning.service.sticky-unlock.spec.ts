/**
 * Bug 3 regression: sequential-unlock must be ONE-WAY.
 *
 * Repro: user completes lessons 1,2,3 (lesson 4 = the single "current"/next
 * slot). Resetting lesson 1 wiped its progress rows → backend reported lesson 1
 * at 0% → the iOS Home (LearningViewModel.mapUnitsToUIModel) recomputes the
 * single "current" slot to the FIRST 0% lesson = lesson 1, so lesson 4 (also 0%,
 * no longer current) flips back to `.locked`. Net effect: resetting an EARLIER
 * lesson re-locked a LATER lesson the user already unlocked.
 *
 * Fix (FE-impact=0): a sticky high-water-mark — `lesson_history_summary.
 * everCompleted` — that survives a reset. getLessonSummaries reports a
 * previously-completed lesson's `completionPercentage` as 100 even when its live
 * source-table progress is 0 after a reset, so the app (which locks purely on
 * completionPercentage==0) keeps it unlocked. The per-tab sub-percentages stay
 * REAL so the user still sees which tab to redo.
 */

import { LearningService } from './learning.service';

type Row = {
  lessonId: number;
  learningLessonId?: number;
  roleplayId?: number;
  learningCompletionPercentage: number;
  speakCompletionPercentage: number;
  roleplayCompletionPercentage: number;
  completionStatus?: boolean | null;
  everCompleted?: boolean;
};

function buildService(rows: Row[]) {
  const queryCalls: Array<{ sql: string; params: unknown[] }> = [];
  const dataSource = {
    query: jest.fn((sql: string, params: unknown[] = []) => {
      queryCalls.push({ sql, params });
      // The first query is the LATERAL summary SELECT; the optional second is
      // the markLessonsUnlocked INSERT (return value ignored by caller).
      if (/INSERT INTO "lesson_history_summary"/.test(sql)) {
        return Promise.resolve([]);
      }
      return Promise.resolve(rows);
    }),
  };
  const coinService = { applyBySourceOnce: jest.fn().mockResolvedValue(0) };

  const service = new LearningService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    dataSource as never,
    {} as never,
    {} as never,
    coinService as never,
  );

  const getLessonSummaries = (
    service as unknown as {
      getLessonSummaries: (userId: string, lessonIds: number[]) => Promise<Row[]>;
    }
  ).getLessonSummaries.bind(service);

  return { getLessonSummaries, queryCalls };
}

const USER = 'user-1';

describe('LearningService — Bug 3 sticky unlock high-water-mark', () => {
  it('reports a previously-completed-then-reset lesson at 100% (keeps it unlocked)', async () => {
    // everCompleted=true, but all live tabs 0% (a reset just wiped them).
    const { getLessonSummaries } = buildService([
      {
        lessonId: 1,
        learningCompletionPercentage: 0,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 0,
        completionStatus: null,
        everCompleted: true,
      },
    ]);

    const [row] = await getLessonSummaries(USER, [1]);

    // Lock-driving field is sticky → FE renders .completed (not .locked).
    expect(row.completionPercentage).toBe(100);
    // Sub-bars stay REAL so the user sees the tab needs redoing.
    expect(row.learningCompletionPercentage).toBe(0);
    expect(row.speakCompletionPercentage).toBe(0);
    expect(row.roleplayCompletionPercentage).toBe(0);
  });

  it('a never-completed unstarted lesson still reports 0% (stays the lockable next slot)', async () => {
    const { getLessonSummaries } = buildService([
      {
        lessonId: 4,
        learningCompletionPercentage: 0,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 0,
        completionStatus: null,
        everCompleted: false,
      },
    ]);

    const [row] = await getLessonSummaries(USER, [4]);

    expect(row.completionPercentage).toBe(0);
  });

  it('end-to-end repro: resetting lesson 1 must NOT re-lock lesson 4', async () => {
    // Post-reset snapshot of lessons 1..5.
    //  L1: reset (everCompleted, live 0)  → must report 100 (stays unlocked)
    //  L2,L3: still complete              → 100
    //  L4: the next slot, never started   → 0 (FE makes it the single .current)
    //  L5: never unlocked                 → 0 (.locked)
    const { getLessonSummaries } = buildService([
      { lessonId: 1, learningCompletionPercentage: 0, speakCompletionPercentage: 0, roleplayCompletionPercentage: 0, everCompleted: true },
      { lessonId: 2, learningCompletionPercentage: 100, speakCompletionPercentage: 100, roleplayCompletionPercentage: 100, completionStatus: true, everCompleted: true },
      { lessonId: 3, learningCompletionPercentage: 100, speakCompletionPercentage: 100, roleplayCompletionPercentage: 100, completionStatus: true, everCompleted: true },
      { lessonId: 4, learningCompletionPercentage: 0, speakCompletionPercentage: 0, roleplayCompletionPercentage: 0, everCompleted: false },
      { lessonId: 5, learningCompletionPercentage: 0, speakCompletionPercentage: 0, roleplayCompletionPercentage: 0, everCompleted: false },
    ]);

    const rows = await getLessonSummaries(USER, [1, 2, 3, 4, 5]);
    const pct = (id: number) => rows.find((r) => r.lessonId === id)!.completionPercentage;

    expect(pct(1)).toBe(100); // unlocked (sticky)
    expect(pct(2)).toBe(100);
    expect(pct(3)).toBe(100);
    expect(pct(4)).toBe(0); // FE: first 0% → single .current → unlocked
    expect(pct(5)).toBe(0); // FE: 0% & not current → .locked (correct)

    // Crucially only ONE 0% lesson sits before any 100% one is irrelevant — the
    // important invariant is L4 is the FIRST 0% (current), never L1.
    const firstZero = rows.find((r) => r.completionPercentage === 0)!;
    expect(firstZero.lessonId).toBe(4);
  });

  it('persists the sticky flag when a lesson is observed at 100% without it set', async () => {
    const { getLessonSummaries, queryCalls } = buildService([
      {
        lessonId: 9,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 100,
        roleplayCompletionPercentage: 100,
        completionStatus: true,
        everCompleted: false, // not yet recorded (e.g. agent-driven completion)
      },
    ]);

    await getLessonSummaries(USER, [9]);

    const insert = queryCalls.find((c) => /INSERT INTO "lesson_history_summary"/.test(c.sql));
    expect(insert).toBeDefined();
    expect(insert!.sql).toMatch(/"everCompleted"/);
    expect(insert!.params[0]).toBe(USER);
    expect(insert!.params[1]).toEqual([9]);
  });

  // Bug 2026-06-11 (reset icon vẫn hiển thị "done"): backend phơi thêm field
  // `everCompleted` (sticky) TÁCH KHỎI completionPercentage. FE dùng:
  //   - icon: avg(3 sub-field THẬT) → reset → 0 → "đang học lại"
  //   - unlock: everCompleted (hoặc completionPercentage==100) → vẫn mở khoá.
  // Field này additive → FE-impact=0 cho tới khi FE chủ động đọc.
  it('exposes everCompleted (sticky) SEPARATELY from completionPercentage', async () => {
    const { getLessonSummaries } = buildService([
      {
        lessonId: 1,
        learningCompletionPercentage: 0,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 0,
        completionStatus: null,
        everCompleted: true, // đã từng hoàn thành rồi reset
      },
    ]);

    const [row] = await getLessonSummaries(USER, [1]);

    // unlock-driving sticky flag = true …
    expect((row as unknown as { everCompleted: boolean }).everCompleted).toBe(true);
    // … trong khi % THẬT (qua sub-field) = 0 → FE vẽ icon "đang học lại".
    const realOverall = Math.round(
      (row.learningCompletionPercentage +
        row.speakCompletionPercentage +
        row.roleplayCompletionPercentage) /
        3,
    );
    expect(realOverall).toBe(0);
  });

  it('everCompleted=false cho lesson chưa từng hoàn thành', async () => {
    const { getLessonSummaries } = buildService([
      {
        lessonId: 4,
        learningCompletionPercentage: 0,
        speakCompletionPercentage: 0,
        roleplayCompletionPercentage: 0,
        everCompleted: false,
      },
    ]);

    const [row] = await getLessonSummaries(USER, [4]);
    expect((row as unknown as { everCompleted: boolean }).everCompleted).toBe(false);
  });

  it('does NOT re-persist the sticky flag when already set', async () => {
    const { getLessonSummaries, queryCalls } = buildService([
      {
        lessonId: 9,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 100,
        roleplayCompletionPercentage: 100,
        completionStatus: true,
        everCompleted: true,
      },
    ]);

    await getLessonSummaries(USER, [9]);

    const insert = queryCalls.find((c) => /INSERT INTO "lesson_history_summary"/.test(c.sql));
    expect(insert).toBeUndefined();
  });
});
