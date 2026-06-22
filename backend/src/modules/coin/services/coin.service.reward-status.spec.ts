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
import { BadRequestException } from '@nestjs/common';
import { CoinService } from './coin.service';
import { CoinTransactionSource } from '../entities/coin-transaction.entity';

describe('CoinService.getCompletionRewardStatus (Bug 2026-06-22 — màn nhận coin)', () => {
  function build(existing: { id: string } | null, balance = 100) {
    const calls: Array<Record<string, any>> = [];
    const txRepo = {
      findOne: (opts: Record<string, any>) => {
        calls.push(opts);
        return Promise.resolve(existing);
      },
    };
    const userRepo = { findOne: () => Promise.resolve({ id: 'u', balance }) };
    const svc = new CoinService(
      txRepo as any,
      userRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    return { svc, calls };
  }

  it('coin ĐÃ grant → rewarded=true + amount + balanceAfter', async () => {
    const { svc, calls } = build({ id: 'tx1' }, 132);
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      31,
    );
    expect(res).toEqual({ rewarded: true, amount: 10, balanceAfter: 132 });
    // query theo (source, idempotency_key) KHỚP key choke-point — KHÔNG đoán "tx mới vs previousData"
    expect(calls[0].where.source).toBe(CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY);
    expect((calls[0].where.idempotencyKey as any).value).toBe('complete_roleplay:u:31:a%');
    expect(calls[0].select).toEqual(['id']);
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
