import { CoinService } from './coin.service';
import {
  CoinTransaction,
  CoinTransactionSource,
  CoinTransactionType,
} from '../entities/coin-transaction.entity';

/**
 * Bug 3 regression — coins must NOT change when a result screen is closed.
 *
 * The learning/speak/roleplay completion code paths re-run when the result
 * screen is opened, closed, and re-opened. Before the fix, the +5 / +10 reward
 * grant had no idempotency guard, so every re-hit re-applied (or, combined with
 * the FE refetch, appeared to net out) the reward — exactly the +5 / +10
 * amounts the user reported being wrongly deducted on close.
 *
 * These tests drive `CoinService.applyBySourceOnce` against an in-memory fake of
 * the `users` + `coin_transactions` tables (including the UNIQUE partial index
 * on `idempotency_key`). They FAIL on the pre-fix code (non-idempotent
 * `applyBySource`, which would double the balance) and PASS after the fix.
 */
describe('CoinService — one-time completion grants are idempotent (Bug 3)', () => {
  const USER_ID = 'user-1';
  const UNIQUE_VIOLATION = '23505';

  let balance: number;
  let txStore: CoinTransaction[];
  let service: CoinService;

  // Insert a coin_transaction, enforcing the partial UNIQUE index on a non-null
  // idempotency_key (mirrors uq_coin_tx_idempotency_key in the migration).
  const insertTx = (tx: Partial<CoinTransaction>) => {
    if (tx.idempotencyKey) {
      const clash = txStore.some((t) => t.idempotencyKey === tx.idempotencyKey);
      if (clash) {
        const err = new Error('duplicate key value violates unique constraint') as Error & {
          code: string;
        };
        err.code = UNIQUE_VIOLATION;
        throw err;
      }
    }
    txStore.push(tx as CoinTransaction);
    return tx as CoinTransaction;
  };

  beforeEach(() => {
    balance = 100;
    txStore = [];

    const userRow = () => ({ id: USER_ID, balance: balance.toFixed(2) });

    const txRepo = {
      // create() just echoes the payload (as TypeORM does)
      create: (payload: Partial<CoinTransaction>) => payload as CoinTransaction,
      // query builder used by hasTransactionWithKey()
      createQueryBuilder: () => {
        let key: string | undefined;
        const qb: Record<string, unknown> = {
          where: (_clause: string, params: { idempotencyKey?: string }) => {
            key = params?.idempotencyKey;
            return qb;
          },
          andWhere: () => qb,
          getCount: async () => txStore.filter((t) => t.idempotencyKey === key).length,
        };
        return qb;
      },
      findOne: async () => userRow(),
    };

    const userRepo = {
      findOne: async () => userRow(),
    };

    const streakRepo = {
      findOne: async () => ({ userId: USER_ID, coinBalance: balance }),
      create: (p: Record<string, unknown>) => p,
      save: async (p: Record<string, unknown>) => p,
    };

    // Transactional manager: writing a User updates our in-memory balance;
    // writing a CoinTransaction enforces the unique key, surfacing 23505.
    const manager = {
      findOne: async () => ({ id: USER_ID, balance: balance.toFixed(2) }),
      save: async (entity: Record<string, unknown>) => {
        if (entity && typeof entity.balance === 'string') {
          balance = Number(entity.balance);
          return entity;
        }
        if (entity && Object.prototype.hasOwnProperty.call(entity, 'amount')) {
          return insertTx(entity as Partial<CoinTransaction>);
        }
        return entity;
      },
    };

    const queryRunner = {
      connect: jest.fn().mockResolvedValue(undefined),
      startTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      manager,
    };

    const dataSource = {
      createQueryRunner: () => queryRunner,
    };

    const logger = { log: jest.fn(), error: jest.fn() };
    const cacheInvalidation = { invalidateUserAggregates: jest.fn().mockResolvedValue(undefined) };

    service = new CoinService(
      txRepo as never,
      userRepo as never,
      streakRepo as never,
      dataSource as never,
      logger as never,
      cacheInvalidation as never,
      { emitAsync: async () => [] } as never, // eventEmitter (grant-on-demand) — no-op cho idempotent tests
    );
  });

  it('grants COMPLETE_LESSON_LEARN (+5) exactly once across repeated result-screen hits', async () => {
    const key = `complete_learn:${USER_ID}:42`;

    const first = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      key,
    );
    expect(first.balance).toBe(105); // +5 once

    // Result screen closed then re-opened -> completion path re-hit twice more.
    const second = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      key,
    );
    const third = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      key,
    );

    expect(second.balance).toBe(105); // unchanged on close/re-open
    expect(third.balance).toBe(105);
    expect(balance).toBe(105);

    // Exactly one credit recorded in the ledger.
    const learnCredits = txStore.filter(
      (t) =>
        t.source === CoinTransactionSource.COMPLETE_LESSON_LEARN &&
        t.type === CoinTransactionType.CREDIT,
    );
    expect(learnCredits).toHaveLength(1);
  });

  it('grants COMPLETE_LESSON_ROLEPLAY (+10) exactly once across repeated result-screen hits', async () => {
    const key = `complete_roleplay:${USER_ID}:7`;

    const first = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      key,
    );
    expect(first.balance).toBe(110); // +10 once

    const second = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      key,
    );
    expect(second.balance).toBe(110); // closing the result screen does not deduct
    expect(balance).toBe(110);

    expect(
      txStore.filter((t) => t.source === CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY),
    ).toHaveLength(1);
  });

  it('treats a concurrent first grant (unique-key 23505) as a no-op idempotent success', async () => {
    const key = `complete_roleplay:${USER_ID}:99`;
    // Simulate a racing first grant that already committed the keyed row.
    txStore.push({
      userId: USER_ID,
      amount: 10,
      type: CoinTransactionType.CREDIT,
      source: CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      idempotencyKey: key,
    } as CoinTransaction);
    balance = 110;

    const res = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      key,
    );

    expect(res.balance).toBe(110); // no double credit, no deduction
    expect(
      txStore.filter((t) => t.source === CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY),
    ).toHaveLength(1);
  });

  it('keeps distinct lessons independent (different keys still each grant once)', async () => {
    await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      `complete_learn:${USER_ID}:1`,
    );
    const res = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_LEARN,
      `complete_learn:${USER_ID}:2`,
    );
    expect(res.balance).toBe(110); // +5 lesson 1, +5 lesson 2
    expect(balance).toBe(110);
  });

  // STANDALONE roleplay completion is meant to grant +30 (the learning-path
  // variant grants the +10 default). Every grant site passes the intended
  // amount as `amountOverride`; before the fix `resolveAmount` discarded it so
  // the DB only ever credited +10 while the FE displayed +30. These pin that the
  // override is honored for COMPLETE_LESSON_ROLEPLAY without leaking to the
  // learning-path default.
  it('grants +30 for a standalone roleplay (amountOverride honored)', async () => {
    const res = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER_ID}:1104`,
      30,
    );
    expect(res.balance).toBe(130); // +30 standalone, matches the FE-displayed reward
    expect(balance).toBe(130);

    const credit = txStore.filter(
      (t) => t.source === CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
    );
    expect(credit).toHaveLength(1);
    expect(credit[0].amount).toBe(30);
  });

  // 2026-06-23: bottom-bar/My RolePlay grant qua source RIÊNG STANDALONE_ROLEPLAY_COMPLETED,
  // amount +30 lấy thẳng từ sourceAmountMap (KHÔNG cần override) → Coin History phân biệt rõ.
  it('grants +30 cho STANDALONE_ROLEPLAY_COMPLETED (bottom-bar) qua sourceAmountMap', async () => {
    const res = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
      `complete_roleplay:${USER_ID}:2222`,
    );
    expect(res.balance).toBe(130);
    expect(balance).toBe(130);

    const credit = txStore.filter(
      (t) => t.source === CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
    );
    expect(credit).toHaveLength(1);
    expect(credit[0].amount).toBe(30);
  });

  it('still grants the +10 default for a learning-path roleplay (no override)', async () => {
    const res = await service.applyBySourceOnce(
      USER_ID,
      CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
      `complete_roleplay:${USER_ID}:31`,
    );
    expect(res.balance).toBe(110); // +10 default for the LEARNING-type path
    expect(balance).toBe(110);
  });
});
