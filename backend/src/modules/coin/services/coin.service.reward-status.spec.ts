/**
 * 2026-06-22 — Bug [màn "nhận coin" thi thoảng báo lỗi hệ thống dù coin ĐÃ cộng].
 *
 * FE cũ poll getCoins tìm "tx MỚI kể từ receive()" → RACE với grant ở choke-point (grant nằm
 * ở request/thời điểm KHÁC + idempotent + buffer 5') → lúc lỗi lúc không. Verify DB: grant
 * completion (complete_lesson_learn/speak/roleplay/all_tabs) ĐỀU fire bình thường.
 *
 * Fix: endpoint READ-ONLY `getCompletionRewardStatus` — kiểm tra DETERMINISTIC coin của
 * (source, lessonId) đã grant chưa (idempotency_key `complete_*:${userId}:${lessonId}:a%`,
 * khớp key choke-point MỌI attempt). KHÔNG tự grant (an toàn, không exploit) → FE đọc `rewarded`
 * thay vì đoán "tx mới" → hết race.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { BadRequestException } from '@nestjs/common';
import { CoinService } from './coin.service';
import { CoinTransactionSource } from '../entities/coin-transaction.entity';

describe('grant-on-demand wiring (source-lock — fix nhận coin Tab1/Tab3/RolePlay)', () => {
  const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');

  it('coin.service phát COIN_COMPLETION_ENSURE_EVENT khi CHƯA grant', () => {
    const src = read('./coin.service.ts');
    expect(src).toContain('COIN_COMPLETION_ENSURE_EVENT');
    expect(src).toContain('emitAsync(COIN_COMPLETION_ENSURE_EVENT');
  });

  it('learning.service + role-play-livekit.service có @OnEvent listener grant', () => {
    const learn = read('../../learning/services/learning.service.ts');
    expect(learn).toContain('@OnEvent(COIN_COMPLETION_ENSURE_EVENT)');
    expect(learn).toContain('getLessonSummaries(userId, lessonIds)');
    const rp = read('../../role-play-livekit/services/role-play-livekit.service.ts');
    expect(rp).toContain('@OnEvent(COIN_COMPLETION_ENSURE_EVENT)');
    expect(rp).toContain('getAllDataRoleplay({ userId }');
  });
});

describe('CoinService.getCompletionRewardStatus (Bug 2026-06-22 — màn nhận coin)', () => {
  function build(
    existing: { id: string; amount?: number } | null,
    balance = 100,
    grantOnEmit: { id: string; amount?: number } | null = null,
  ) {
    const calls: Array<Record<string, any>> = [];
    let current = existing;
    const txRepo = {
      findOne: (opts: Record<string, any>) => {
        calls.push(opts);
        return Promise.resolve(current);
      },
    };
    const userRepo = { findOne: () => Promise.resolve({ id: 'u', balance }) };
    // emitAsync mô phỏng listener choke-point grant on-demand: set `current` = tx vừa grant.
    const eventEmitter = {
      emitAsync: async () => {
        if (grantOnEmit) current = grantOnEmit;
        return [];
      },
    };
    const svc = new CoinService(
      txRepo as any,
      userRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      eventEmitter as any,
    );
    return { svc, calls };
  }

  it('coin ĐÃ grant → rewarded=true + amount (map) + match theo (source, key)', async () => {
    const { svc, calls } = build({ id: 'tx1' }, 132);
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      31,
    );
    expect(res).toEqual({ rewarded: true, amount: 10, balanceAfter: 132 });
    // Lọc theo (source, idempotency_key) — bottom-bar grant source RIÊNG nên FE phải query ĐÚNG source.
    expect(calls[0].where.source).toBe(CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY);
    expect((calls[0].where.idempotencyKey as any).value).toBe('complete_roleplay:u:31:a%');
    expect(calls[0].select).toEqual(['id']);
  });

  // Bottom-bar grant dưới source RIÊNG STANDALONE_ROLEPLAY_COMPLETED (+30) → FE query ĐÚNG source này
  // (distinct với complete_lesson_roleplay LearnPath; FE update CoinSourceType) → rewarded=true, amount 30 (map).
  it('bottom-bar query STANDALONE_ROLEPLAY_COMPLETED → rewarded=true, amount 30 (distinct source)', async () => {
    const { svc, calls } = build({ id: 'tx-rp' }, 162);
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      1104,
    );
    expect(res).toEqual({ rewarded: true, amount: 30, balanceAfter: 162 });
    expect(calls[0].where.source).toBe(CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED);
  });

  // GRANT-on-demand (fix "nhận coin báo lỗi" Tab1/Tab3/RolePlay): chưa grant lúc FE poll (grant Home fire
  // muộn) → emit COIN_COMPLETION_ENSURE_EVENT → listener grant → re-check thấy → rewarded=true.
  // FAIL-before: code cũ READ-ONLY → existing=null → rewarded=false → FE lỗi.
  it('CHƯA grant lúc poll → emit grant-on-demand → granted → rewarded=true', async () => {
    const { svc } = build(null, 100, { id: 'g' });
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      1104,
    );
    // amount = sourceAmountMap[COMPLETE_LESSON_ROLEPLAY] = 10 (source-specific).
    expect(res).toEqual({ rewarded: true, amount: 10, balanceAfter: 100 });
  });

  it('coin CHƯA grant → rewarded=false', async () => {
    const { svc } = build(null, 50);
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.COMPLETE_ALL_TABS,
      5,
    );
    expect(res).toEqual({ rewarded: false, amount: 20, balanceAfter: 50 });
  });

  it('lessonId khác → key Like ĐÚNG lessonId (12 không match 123)', async () => {
    const { svc, calls } = build(null);
    await svc.getCompletionRewardStatus('u', CoinTransactionSource.COMPLETE_LESSON_LEARN, 12);
    expect((calls[0].where.idempotencyKey as any).value).toBe('complete_learn:u:12:a%');
  });

  it('milestone (PRONUNCIATION_MILESTONE_80) → check theo SOURCE, KHÔNG cần lessonId/idempotencyKey', async () => {
    const { svc, calls } = build({ id: 'm1' }, 200);
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.PRONUNCIATION_MILESTONE_80,
    );
    expect(res).toEqual({ rewarded: true, amount: 20, balanceAfter: 200 });
    expect(calls[0].where.source).toBe(CoinTransactionSource.PRONUNCIATION_MILESTONE_80);
    expect(calls[0].where.idempotencyKey).toBeUndefined();
  });

  it('completion source THIẾU lessonId → BadRequest', async () => {
    const { svc } = build(null);
    await expect(
      svc.getCompletionRewardStatus('u', CoinTransactionSource.COMPLETE_LESSON_LEARN),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('source KHÔNG phải completion (DAILY_LOGIN) → BadRequest, KHÔNG query (không exploit)', async () => {
    const { svc, calls } = build(null);
    await expect(
      svc.getCompletionRewardStatus('u', CoinTransactionSource.DAILY_LOGIN, 1),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(calls.length).toBe(0);
  });
});
