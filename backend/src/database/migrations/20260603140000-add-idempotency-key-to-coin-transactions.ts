import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bug 3 (coins wrongly changed when closing a result screen).
 *
 * Root cause: the one-time completion rewards (COMPLETE_LESSON_LEARN +5,
 * COMPLETE_LESSON_SPEAK +5, COMPLETE_LESSON_ROLEPLAY +10) were granted by
 * `CoinService.applyBySource` with NO idempotency guard. Each time the
 * completion code path runs again (the agent re-polls `/agent/next-instruction`
 * after the lesson is already complete, or `confirmNextWord` re-saves a word at
 * 100%, i.e. the user opening / closing / re-opening the result screen), the
 * reward was re-applied — diverging the ledger and the displayed balance by
 * exactly the reward amount.
 *
 * Fix is purely ADDITIVE: a nullable `idempotency_key` column on
 * `coin_transactions` with a UNIQUE index. Completion grants now write a
 * lesson-scoped key, so the reward is recorded exactly once. Existing rows keep
 * `idempotency_key = NULL` (not part of the unique constraint), so no historical
 * data is touched and no API/DB contract changes shape.
 */
export class AddIdempotencyKeyToCoinTransactions20260603140000 implements MigrationInterface {
  name = 'AddIdempotencyKeyToCoinTransactions20260603140000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
ALTER TABLE coin_transactions
ADD COLUMN IF NOT EXISTS idempotency_key varchar(255);
    `);
    // Partial unique index: only enforce uniqueness on non-null keys so all
    // legacy / non-idempotent transactions (NULL key) remain unconstrained.
    await queryRunner.query(`
CREATE UNIQUE INDEX IF NOT EXISTS uq_coin_tx_idempotency_key
ON coin_transactions (idempotency_key)
WHERE idempotency_key IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS uq_coin_tx_idempotency_key;`);
    await queryRunner.query(`
ALTER TABLE coin_transactions
DROP COLUMN IF EXISTS idempotency_key;
    `);
  }
}
