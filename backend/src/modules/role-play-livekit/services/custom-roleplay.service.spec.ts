import * as fs from 'fs';
import * as path from 'path';
import { CustomRoleplayService } from './custom-roleplay.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';

describe('CustomRoleplayService', () => {
  // 12 params (2026-06-24: +coinService +logger TRƯỚC các repo).
  const buildService = (deps: any = {}) =>
    new CustomRoleplayService(
      {} as any, // dataSource
      {} as any, // openaiService
      {} as any, // cacheService
      {} as any, // cacheInvalidation
      (deps.historyService ?? {}) as any, // historyService
      {} as any, // characterService
      (deps.coinService ?? {}) as any, // coinService
      {} as any, // logger
      (deps.roleplayRepo ?? {}) as any, // roleplayRepo
      {} as any, // taskRepo
      {} as any, // characterRepo
      {} as any, // userRepo
    );

  it('parses valid GPT response with exactly 3 tasks', () => {
    const svc = buildService() as any;
    const raw = JSON.stringify({
      icon: '☕',
      tasks: [
        { title: 'Start', content: 'Say hello' },
        { title: 'Ask', content: 'Ask for a drink' },
        { title: 'Close', content: 'Thank and finish' },
      ],
    });
    const parsed = svc.parseGptResult(raw);
    expect(parsed.icon).toBe('☕');
    expect(parsed.tasks).toHaveLength(3);
  });

  it('rejects GPT response without exactly 3 tasks', () => {
    const svc = buildService() as any;
    const raw = JSON.stringify({
      icon: '☕',
      tasks: [{ title: 'Only', content: 'One' }],
    });
    expect(() => svc.parseGptResult(raw)).toThrow();
  });

  // --- Bug 2026-06-24: My RolePlay (custom) hoàn thành nhưng KHÔNG được +30 coin ---

  it('grants STANDALONE_ROLEPLAY_COMPLETED (+30) idempotent-key cho My RolePlay đã hoàn thành', async () => {
    const applyBySourceOnce = jest.fn().mockResolvedValue(undefined);
    const svc = buildService({
      roleplayRepo: { find: jest.fn().mockResolvedValue([{ id: 1559 }]) },
      historyService: {
        getHistoryManyIds: jest
          .fn()
          .mockResolvedValue([{ roleplayId: 1559, completionStatus: true, attempt: 1 }]),
      },
      coinService: { applyBySourceOnce },
    }) as any;

    await svc.grantCustomRoleplayCompletionCoins('user-abc');

    expect(applyBySourceOnce).toHaveBeenCalledWith(
      'user-abc',
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      'complete_roleplay:user-abc:1559:a1',
    );
  });

  it('attempt-scoped key (reset → re-complete re-grant): attempt=3 → :a3', async () => {
    const applyBySourceOnce = jest.fn().mockResolvedValue(undefined);
    const svc = buildService({
      roleplayRepo: { find: jest.fn().mockResolvedValue([{ id: 1559 }]) },
      historyService: {
        getHistoryManyIds: jest
          .fn()
          .mockResolvedValue([{ roleplayId: 1559, completionStatus: true, attempt: 3 }]),
      },
      coinService: { applyBySourceOnce },
    }) as any;

    await svc.grantCustomRoleplayCompletionCoins('u');
    expect(applyBySourceOnce).toHaveBeenCalledWith(
      'u',
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      'complete_roleplay:u:1559:a3',
    );
  });

  it('KHÔNG grant khi custom roleplay CHƯA hoàn thành (completionStatus != true)', async () => {
    const applyBySourceOnce = jest.fn();
    const svc = buildService({
      roleplayRepo: { find: jest.fn().mockResolvedValue([{ id: 1559 }]) },
      historyService: {
        getHistoryManyIds: jest
          .fn()
          .mockResolvedValue([{ roleplayId: 1559, completionStatus: false, attempt: 1 }]),
      },
      coinService: { applyBySourceOnce },
    }) as any;

    await svc.grantCustomRoleplayCompletionCoins('u');
    expect(applyBySourceOnce).not.toHaveBeenCalled();
  });

  it('query custom roleplay SCOPE theo user (userId + isCustom)', async () => {
    let captured: any;
    const find = jest.fn().mockImplementation((opts: any) => {
      captured = opts;
      return Promise.resolve([]);
    });
    const svc = buildService({ roleplayRepo: { find } }) as any;
    await svc.grantCustomRoleplayCompletionCoins('user-abc');
    expect(captured.where).toEqual({ userId: 'user-abc', isCustom: true });
  });

  it('source-lock: listener @OnEvent + STANDALONE source + idempotent key + listCustom grant', () => {
    const SRC = fs.readFileSync(path.join(__dirname, 'custom-roleplay.service.ts'), 'utf8');
    expect(SRC).toContain('@OnEvent(COIN_COMPLETION_ENSURE_EVENT)');
    expect(SRC).toContain('ensureCustomRoleplayGrantsOnDemand');
    expect(SRC).toContain('CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED');
    expect(SRC).toContain('complete_roleplay:${userId}:${roleplayId}:a${attempt}');
    expect(SRC).toContain('applyBySourceOnce');
    // listCustom (choke-point) cũng grant
    expect(SRC).toContain('grantStandaloneCoins(query.userId');
    // PHẢI idempotent — KHÔNG dùng applyBySource() trần (double-grant)
    expect(SRC).not.toMatch(/applyBySource\(/);
  });
});
