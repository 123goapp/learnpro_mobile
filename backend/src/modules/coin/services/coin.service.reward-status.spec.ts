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

  // 2026-06-24 — reset re-grant: reward-status roleplay match attempt HIỆN TẠI (MAX exact-key,
  // KHÔNG :a% any) + 2 listener grant theo attempt MAX (khớp reward-status, phòng nhiều history row).
  it('reward-status roleplay MAX(attempt) exact-key + listener Math.max (reset re-grant)', () => {
    const coin = read('./coin.service.ts');
    expect(coin).toContain('isRoleplaySource');
    expect(coin).toContain('MAX(attempt)');
    expect(coin).toContain('roleplayCurrentKey');
    // roleplay grant TRỰC TIẾP (verify cs=true) — deterministic, không phụ thuộc listener
    expect(coin).toContain('roleplayDone');
    expect(coin).toContain('bool_or("completionStatus" IS TRUE)');
    expect(coin).toContain('applyBySourceOnce(userId, source, roleplayCurrentKey)');
    const rp = read('../../role-play-livekit/services/role-play-livekit.service.ts');
    expect(rp).toContain('Math.max(attemptByRoleplayId.get(history.roleplayId)');
    const custom = read('../../role-play-livekit/services/custom-roleplay.service.ts');
    expect(custom).toContain('Math.max(attemptByRoleplayId.get(h.roleplayId)');
  });
});

describe('CoinService.getCompletionRewardStatus (Bug 2026-06-22 — màn nhận coin)', () => {
  function build(
    existing: { id: string; amount?: number } | null,
    balance = 100,
    grantOnEmit: { id: string; amount?: number } | null = null,
    roleplayAttempt = 1,
    roleplayDone = true,
  ) {
    const calls: Array<Record<string, any>> = [];
    let current = existing;
    const txRepo = {
      findOne: (opts: Record<string, any>) => {
        calls.push(opts);
        return Promise.resolve(current);
      },
      // 2026-06-24: reward-status roleplay resolve attempt HIỆN TẠI + cs=true từ history_roleplay_livekit.
      manager: {
        query: () => Promise.resolve([{ att: roleplayAttempt, done: roleplayDone }]),
      },
    };
    const userRepo = { findOne: () => Promise.resolve({ id: 'u', balance }) };
    // emitAsync (non-roleplay) mô phỏng listener choke-point grant: set `current` = tx vừa grant.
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
    // roleplay grant TRỰC TIẾP (applyBySourceOnce) mô phỏng: set `current` = tx vừa grant.
    (svc as any).applyBySourceOnce = async () => {
      if (grantOnEmit) current = grantOnEmit;
      return {};
    };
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
    // 2026-06-24: roleplay match EXACT `:a<currentAttempt>` (attempt=1 mặc định), KHÔNG `:a%`.
    expect(calls[0].where.idempotencyKey).toBe('complete_roleplay:u:31:a1');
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

  // GRANT-on-demand: chưa grant lúc FE poll → ROLEPLAY grant TRỰC TIẾP (applyBySourceOnce, verify
  // cs=true) → re-check thấy → rewarded=true. FAIL-before: code READ-ONLY → existing=null → rewarded=false.
  it('CHƯA grant lúc poll (roleplay) → grant trực tiếp → rewarded=true', async () => {
    const { svc } = build(null, 100, { id: 'g' });
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      1104,
    );
    // amount = sourceAmountMap[COMPLETE_LESSON_ROLEPLAY] = 10 (source-specific).
    expect(res).toEqual({ rewarded: true, amount: 10, balanceAfter: 100 });
  });

  // cs != true (roleplay chưa hoàn thành thật) → KHÔNG grant trực tiếp (chống exploit "claim bài chưa học").
  it('roleplay CHƯA hoàn thành (done=false) → KHÔNG grant → rewarded=false', async () => {
    const { svc } = build(null, 100, { id: 'g' }, 1, false); // roleplayDone=false
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      1104,
    );
    expect(res.rewarded).toBe(false);
  });

  // 2026-06-24 — RESET re-grant (bug "reset học lại không cộng thêm coin"). Reset BUMP attempt →
  // re-completion phải thưởng lại. Coin attempt CŨ (`:a1`) tồn tại; reward-status PHẢI check EXACT
  // attempt HIỆN TẠI (`:a2`=MAX từ history_roleplay_livekit), KHÔNG `:a%` (any) → không bị coin cũ
  // chặn → emit grant `:a2` → rewarded=true. FAIL-before: code cũ `Like(:a%)` khớp `:a1` → existing
  // truthy → KHÔNG emit → reset không bao giờ cộng lại.
  it('RESET roleplay: check EXACT :a<MAX> (string), coin attempt cũ KHÔNG chặn → grant trực tiếp :a2 → rewarded=true', async () => {
    const granted = new Set<string>(['complete_roleplay:u:1104:a1']); // coin attempt CŨ
    const calls: any[] = [];
    const txRepo = {
      findOne: (opts: any) => {
        calls.push(opts);
        const key = opts.where.idempotencyKey;
        return Promise.resolve(typeof key === 'string' && granted.has(key) ? { id: key } : null);
      },
      manager: { query: () => Promise.resolve([{ att: 2, done: true }]) }, // attempt=2 (reset), cs=true
    };
    const userRepo = { findOne: () => Promise.resolve({ id: 'u', balance: 222 }) };
    const eventEmitter = { emitAsync: async () => [] };
    const svc = new CoinService(
      txRepo as any,
      userRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      eventEmitter as any,
    );
    // roleplay grant TRỰC TIẾP attempt hiện tại (KHÔNG qua listener/emit)
    (svc as any).applyBySourceOnce = async (_uid: string, _src: any, key: string) => {
      granted.add(key);
      return {};
    };
    const grantSpy = jest.spyOn(svc as any, 'applyBySourceOnce');
    const res = await svc.getCompletionRewardStatus(
      'u',
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      1104,
    );
    // key check ĐÚNG attempt hiện tại (a2) — string exact, KHÔNG phải FindOperator(:a%)
    expect(calls[0].where.idempotencyKey).toBe('complete_roleplay:u:1104:a2');
    expect(typeof calls[0].where.idempotencyKey).toBe('string');
    // grant trực tiếp ĐÚNG key attempt mới
    expect(grantSpy).toHaveBeenCalledWith('u', CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED, 'complete_roleplay:u:1104:a2');
    expect(res.rewarded).toBe(true); // coin a1 cũ KHÔNG chặn → grant a2 → rewarded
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
