/**
 * Bug 2026-06-12 regression: RolePlay hoàn thành ĐỦ task nhưng tile Home + màn
 * Detail hiện 0% / task chưa Done (status không cập nhật).
 *
 * Repro: một (userId, roleplayId) có NHIỀU history_roleplay_livekit row:
 *   - row in-progress RỖNG cũ (tasks=[], completionStatus=false)
 *   - row HOÀN THÀNH mới hơn (tasks=[1,2,3], completionStatus=true, 100%)
 * FE đọc `data.first` của GET /chat-roleplay-livekit/history để suy trạng thái
 * task (RoleplayDetailViewModel + LessonDetailViewModel). `getHistory` cũ
 * `order createdAt DESC` rồi `.reverse()` → `.first` = row CŨ NHẤT (row rỗng)
 * → completedTasks=[] → mọi task .upcoming → tile 0% / chưa Done.
 *
 * Fix: HIGH-WATER-MARK — sort completionStatus DESC, completionPercentage DESC,
 * createdAt DESC để `.first` = row tiến độ cao nhất; gộp UNION tasks (+ OR cs,
 * MAX %) vào row dẫn đầu để legacy split-task vẫn báo đủ.
 */

import { ChatRoleplayLivekitService } from './chat-roleplay-livekit.service';

function buildService(rows: any[]) {
  const historyRepo = {
    findAndCount: async () => [rows, rows.length],
  };
  const dataSource = {
    getRepository: (_entity: any) => historyRepo,
  };
  const service = new ChatRoleplayLivekitService(
    dataSource as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return service;
}

describe('ChatRoleplayLivekitService.getHistory — high-water-mark row as data.first', () => {
  it('data.first = row HOÀN THÀNH (118) chứ không phải row rỗng cũ (117)', async () => {
    const service = buildService([
      // findAndCount trả theo createdAt DESC: [118 (mới, completed), 117 (cũ, rỗng)]
      {
        id: 118,
        completionStatus: true,
        completionPercentage: 100,
        tasks: [1, 2, 3],
        createdAt: '2026-06-12T00:17:18.000Z',
      },
      {
        id: 117,
        completionStatus: false,
        completionPercentage: 0,
        tasks: [],
        createdAt: '2026-06-12T00:12:51.000Z',
      },
    ]);

    const res = await service.getHistory('user-1', 1, 10, 1104);

    expect(res.data[0].id).toBe(118);
    expect(res.data[0].completionStatus).toBe(true);
    expect(res.data[0].completionPercentage).toBe(100);
    expect(res.data[0].tasks).toEqual([1, 2, 3]);
  });

  it('legacy split-task: gộp UNION tasks qua nhiều row vào data.first', async () => {
    const service = buildService([
      {
        id: 122,
        completionStatus: false,
        completionPercentage: 67,
        tasks: [2, 3],
        createdAt: '2026-06-12T01:00:00.000Z',
      },
      {
        id: 121,
        completionStatus: false,
        completionPercentage: 67,
        tasks: [1, 2],
        createdAt: '2026-06-12T00:50:00.000Z',
      },
    ]);

    const res = await service.getHistory('user-1', 1, 10, 1130);

    // union {1,2} ∪ {2,3} = {1,2,3} → FE thấy đủ 3 task
    expect(res.data[0].tasks).toEqual([1, 2, 3]);
    expect(res.data[0].completionPercentage).toBe(67); // MAX %
  });

  it('1 row thường: giữ nguyên (non-destructive)', async () => {
    const service = buildService([
      {
        id: 200,
        completionStatus: true,
        completionPercentage: 100,
        tasks: [1, 2, 3],
        createdAt: '2026-06-12T02:00:00.000Z',
      },
    ]);

    const res = await service.getHistory('user-1', 1, 10, 1140);

    expect(res.data).toHaveLength(1);
    expect(res.data[0].id).toBe(200);
    expect(res.data[0].tasks).toEqual([1, 2, 3]);
    expect(res.meta.total).toBe(1);
  });

  it('không có history → data rỗng, không lỗi', async () => {
    const service = buildService([]);
    const res = await service.getHistory('user-1', 1, 10, 1199);
    expect(res.data).toEqual([]);
    expect(res.meta.total).toBe(0);
  });
});
