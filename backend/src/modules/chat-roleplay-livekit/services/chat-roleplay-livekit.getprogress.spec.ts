/**
 * Bug 2026-06-11 regression: RolePlay vào lại → chat TRỐNG dù DB còn message.
 *
 * Repro: một (userId, roleplayId) có 2 history_roleplay_livekit row:
 *   - row rỗng bị bỏ dở (0 message)
 *   - row thật có chat (13 message) — CÓ THỂ đã completionStatus=true
 * `getProgress` cũ dùng `findOne({ where:{userId,roleplayId} })` KHÔNG
 * order/không lọc → trả NGẪU NHIÊN → trúng row rỗng → FE chat trống.
 *
 * Fix: chọn history row có HOẠT ĐỘNG CHAT mới nhất —
 *   leftJoin progress + GROUP BY h.id
 *   ORDER BY MAX(p."createdAt") DESC NULLS LAST, h."createdAt" DESC, h.id DESC
 * Row rỗng (không có progress) rớt xuống cuối → luôn trả thread thật, bất kể
 * completionStatus. Test khóa: (a) hình dạng query chọn row; (b) progress fetch
 * theo ĐÚNG history.id được chọn + reverse về chronological.
 */

import { ChatRoleplayLivekitService } from './chat-roleplay-livekit.service';

function buildService(opts: {
  selectedHistory: { id: number } | null;
  progressRowsByHistoryId: Record<number, any[]>;
}) {
  const orderByCalls: Array<{ sort: string; order?: string; nulls?: string }> = [];
  const historyQbFlags = { leftJoinedProgress: false, groupedById: false };
  const progressWhereParams: Array<{ historyId: number }> = [];

  const historyRepo = {
    createQueryBuilder: () => {
      const hqb: any = {
        leftJoin: (_e: any, alias: string) => {
          if (alias === 'p') historyQbFlags.leftJoinedProgress = true;
          return hqb;
        },
        where: () => hqb,
        andWhere: () => hqb,
        groupBy: (col: string) => {
          if (/h\.id/.test(col)) historyQbFlags.groupedById = true;
          return hqb;
        },
        orderBy: (sort: string, order?: string, nulls?: string) => {
          orderByCalls.push({ sort, order, nulls });
          return hqb;
        },
        addOrderBy: (sort: string, order?: string, nulls?: string) => {
          orderByCalls.push({ sort, order, nulls });
          return hqb;
        },
        getOne: async () => opts.selectedHistory,
      };
      return hqb;
    },
  };

  const progressRepo = {
    createQueryBuilder: () => {
      let capturedHistoryId = -1;
      const pqb: any = {
        leftJoinAndSelect: () => pqb,
        where: (_sql: string, params: { historyId: number }) => {
          capturedHistoryId = params.historyId;
          progressWhereParams.push(params);
          return pqb;
        },
        orderBy: () => pqb,
        addOrderBy: () => pqb,
        skip: () => pqb,
        take: () => pqb,
        getManyAndCount: async () => {
          const rows = opts.progressRowsByHistoryId[capturedHistoryId] ?? [];
          return [rows, rows.length];
        },
      };
      return pqb;
    },
  };

  const dataSource = {
    getRepository: (entity: any) =>
      entity?.name === 'ProgressRoleplayLivekit' ? progressRepo : historyRepo,
  };

  const service = new ChatRoleplayLivekitService(
    dataSource as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  return { service, orderByCalls, historyQbFlags, progressWhereParams };
}

describe('ChatRoleplayLivekitService.getProgress — pick history row with latest chat activity', () => {
  it('selection query: leftJoin progress + group by h.id + ORDER BY MAX(p.createdAt) DESC NULLS LAST', async () => {
    const { service, orderByCalls, historyQbFlags } = buildService({
      selectedHistory: { id: 101 },
      progressRowsByHistoryId: { 101: [] },
    });

    await service.getProgress('user-1', 1104, 1, 50);

    expect(historyQbFlags.leftJoinedProgress).toBe(true);
    expect(historyQbFlags.groupedById).toBe(true);
    const primary = orderByCalls[0];
    expect(primary.sort).toMatch(/MAX\(p\."createdAt"\)/);
    expect(primary.order).toBe('DESC');
    expect(primary.nulls).toBe('NULLS LAST');
  });

  it('trả message của row có chat (101), KHÔNG phải row rỗng (99) — kể cả khi 101 đã completed', async () => {
    const { service, progressWhereParams } = buildService({
      selectedHistory: { id: 101 }, // SQL đã chọn row hoạt động mới nhất
      progressRowsByHistoryId: {
        99: [],
        // query thật ORDER BY createdAt DESC rồi service .reverse() → chronological
        101: [
          { id: 2, historyRoleplayId: 101, userType: 'user', text: 'Hi there', sequence: 2 },
          { id: 1, historyRoleplayId: 101, userType: 'ai', text: 'Hello!', sequence: 1 },
        ],
      },
    });

    const res = await service.getProgress('user-1', 1104, 1, 50);

    expect(progressWhereParams[0].historyId).toBe(101);
    expect(res.meta.total).toBe(2);
    expect(res.data.map((m: any) => m.text)).toEqual(['Hello!', 'Hi there']);
  });

  it('không có history nào → trả rỗng (không lỗi)', async () => {
    const { service } = buildService({ selectedHistory: null, progressRowsByHistoryId: {} });
    const res = await service.getProgress('user-1', 999, 1, 50);
    expect(res).toEqual({ data: [], meta: { total: 0, page: 1, limit: 50, totalPages: 0 } });
  });
});
