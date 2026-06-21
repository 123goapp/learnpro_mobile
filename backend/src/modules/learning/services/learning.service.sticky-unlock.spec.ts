/**
 * Sequential-unlock must be ONE-WAY (bất biến #99) — qua `everCompleted`, KHÔNG
 * qua completionPercentage.
 *
 * Repro #99 gốc: user hoàn thành lesson 1,2,3 (lesson 4 = slot "current" kế).
 * Reset lesson 1 → progress 0% → FE-thời-đó (khóa thuần theo completionPercentage
 * ==0) đẩy "current" về lesson 1 → lesson 4 (cũng 0%) rớt .locked. → reset lesson
 * SỚM re-lock lesson SAU.
 *
 * Cơ chế hiện tại (sau Bug 2026-06-11 + 2026-06-19): FE khóa/unlock theo cờ sticky
 * `everCompleted` (currentIndex = lesson đầu tiên everCompleted==false), KHÔNG
 * dùng completionPercentage. Vì vậy `getLessonSummaries`:
 *   - trả `completionPercentage` = % THẬT (reset → <100), KHÔNG ép 100;
 *   - trả `everCompleted` sticky (sống sót reset) → FE giữ unlock + render đúng
 *     icon (.inProgress khi reset, KHÔNG .locked).
 *
 * Bug 2026-06-19 (lý do bỏ ép 100): ép completionPercentage=100 khi everCompleted
 * khiến reset-lesson rớt `.locked` trên FE — nhánh `.inProgress` của FE cần
 * `completionPercentage < 100`, mà % bị ép 100 → trượt hết → .locked. Trả % THẬT
 * sửa được; bất biến #99 vẫn giữ vì unlock đi qua everCompleted (lesson đã ✓ giữ
 * everCompleted=true → không bao giờ thành "current" → không re-lock lesson sau).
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

describe('LearningService — sticky unlock (one-way) via everCompleted', () => {
  it('reset lesson đã ✓ → completionPercentage = % THẬT (KHÔNG ép 100), everCompleted=true giữ unlock', async () => {
    // everCompleted=true, nhưng mọi tab live 0% (reset vừa xoá).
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

    // % THẬT (0) → FE render .inProgress ("đang học lại"), KHÔNG ép 100 (gây .locked).
    expect(row.completionPercentage).toBe(0);
    // Cờ sticky giữ unlock (FE: lesson everCompleted=true không bao giờ là "current"/locked).
    expect((row as unknown as { everCompleted: boolean }).everCompleted).toBe(true);
    // Sub-bar vẫn THẬT.
    expect(row.learningCompletionPercentage).toBe(0);
    expect(row.speakCompletionPercentage).toBe(0);
    expect(row.roleplayCompletionPercentage).toBe(0);
  });

  it('Bug 2026-06-21: lesson vừa đạt 100% (everCompleted CHƯA set) → response everCompleted=TRUE NGAY + vẫn upsert sticky', async () => {
    // Triệu chứng: học xong 3 tab nhưng Home chưa Done, ~5 phút sau mới tự Done +
    // không next được lesson kế. Gốc: GET ĐẦU sau hoàn thành trả everCompleted=false
    // (chỉ queue upsert cho lần đọc SAU) → FE badge Done + unlock đều CẦN
    // everCompleted → not-Done tới GET thứ 2 / hết TTL. Fix: lesson đạt 100% trên
    // CHÍNH read này → everCompleted=true ngay.
    const { getLessonSummaries, queryCalls } = buildService([
      {
        lessonId: 3,
        learningCompletionPercentage: 100,
        speakCompletionPercentage: 100,
        roleplayCompletionPercentage: 100,
        completionStatus: true,
        everCompleted: false, // stored CHƯA set (vừa hoàn thành, upsert chưa kịp)
      },
    ]);

    const [row] = await getLessonSummaries(USER, [3]);

    // FIX: phản ánh completion NGAY trong response đầu tiên (không lag 1 GET).
    expect((row as unknown as { everCompleted: boolean }).everCompleted).toBe(true);
    expect(row.completionPercentage).toBe(100);
    expect((row as unknown as { completionStatus: boolean }).completionStatus).toBe(
      true,
    );
    // Upsert sticky VẪN chạy (gate theo storedEverCompleted=false) → persist cờ bền.
    const upsert = queryCalls.find((c) =>
      /INSERT INTO "lesson_history_summary"/.test(c.sql),
    );
    expect(upsert).toBeTruthy();
  });

  it('lesson chưa từng hoàn thành, chưa bắt đầu → 0% + everCompleted=false (slot lockable kế)', async () => {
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
    expect((row as unknown as { everCompleted: boolean }).everCompleted).toBe(false);
  });

  it('end-to-end #99: reset lesson 1 KHÔNG re-lock lesson 4 (unlock qua everCompleted)', async () => {
    // Sau reset:
    //  L1: reset (everCompleted=true, live 0)  → % THẬT 0, FE .inProgress (KHÔNG .locked)
    //  L2,L3: vẫn hoàn thành                    → 100, .completed
    //  L4: slot kế, chưa bắt đầu (everCompleted=false) → 0, FE .current
    //  L5: chưa unlock (everCompleted=false)    → 0, FE .locked
    const { getLessonSummaries } = buildService([
      { lessonId: 1, learningCompletionPercentage: 0, speakCompletionPercentage: 0, roleplayCompletionPercentage: 0, everCompleted: true },
      { lessonId: 2, learningCompletionPercentage: 100, speakCompletionPercentage: 100, roleplayCompletionPercentage: 100, completionStatus: true, everCompleted: true },
      { lessonId: 3, learningCompletionPercentage: 100, speakCompletionPercentage: 100, roleplayCompletionPercentage: 100, completionStatus: true, everCompleted: true },
      { lessonId: 4, learningCompletionPercentage: 0, speakCompletionPercentage: 0, roleplayCompletionPercentage: 0, everCompleted: false },
      { lessonId: 5, learningCompletionPercentage: 0, speakCompletionPercentage: 0, roleplayCompletionPercentage: 0, everCompleted: false },
    ]);

    const rows = await getLessonSummaries(USER, [1, 2, 3, 4, 5]);
    const pct = (id: number) => rows.find((r) => r.lessonId === id)!.completionPercentage;
    const ever = (id: number) =>
      (rows.find((r) => r.lessonId === id) as unknown as { everCompleted: boolean }).everCompleted;

    // % THẬT — reset L1 = 0 (KHÔNG còn ép 100) → FE .inProgress, không .locked.
    expect(pct(1)).toBe(0);
    expect(pct(2)).toBe(100);
    expect(pct(3)).toBe(100);
    expect(pct(4)).toBe(0);
    expect(pct(5)).toBe(0);

    // Unlock đi qua everCompleted: L1,2,3 sticky-true → FE giữ unlock; L4 là lesson
    // đầu tiên everCompleted=false → FE "current" (KHÔNG phải L1) → L4 KHÔNG bị re-lock.
    expect(ever(1)).toBe(true);
    expect(ever(2)).toBe(true);
    expect(ever(3)).toBe(true);
    expect(ever(4)).toBe(false);
    expect(ever(5)).toBe(false);
    const firstNotEver = rows.find(
      (r) => !(r as unknown as { everCompleted: boolean }).everCompleted,
    )!;
    expect(firstNotEver.lessonId).toBe(4);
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

  it('phơi everCompleted (sticky) TÁCH KHỎI completionPercentage', async () => {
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

    // sticky flag (unlock) = true …
    expect((row as unknown as { everCompleted: boolean }).everCompleted).toBe(true);
    // … còn % THẬT (cả overall lẫn sub-field) = 0 → FE icon "đang học lại".
    expect(row.completionPercentage).toBe(0);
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
