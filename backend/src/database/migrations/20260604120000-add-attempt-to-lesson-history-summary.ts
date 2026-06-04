import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: per-(user,lesson) completion-attempt counter on the bundle-level
 * progress row. Drives the COMPLETE_ALL_TABS (+20) idempotency key so the reward
 * is granted exactly-once *per attempt*:
 *
 *  - Re-opening the Overall result screen at 100% no longer re-grants +20
 *    (the key `complete_all_tabs:<user>:<bundle>:a<attempt>` is already spent).
 *  - A full lesson reset bumps `attempt`, so completing all 3 tabs again earns a
 *    fresh +20 (new key) — matching the product rule "reset học lại = lần hoàn
 *    thành mới".
 *
 * NOT NULL DEFAULT 1: existing rows backfill to attempt 1 (their current/first
 * completion), so no behaviour changes for already-rewarded lessons and the FE
 * contract is untouched.
 */
export class AddAttemptToLessonHistorySummary20260604120000 implements MigrationInterface {
  name = 'AddAttemptToLessonHistorySummary20260604120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lesson_history_summary"
      ADD COLUMN IF NOT EXISTS "attempt" integer NOT NULL DEFAULT 1
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lesson_history_summary"
      DROP COLUMN IF EXISTS "attempt"
    `);
  }
}
