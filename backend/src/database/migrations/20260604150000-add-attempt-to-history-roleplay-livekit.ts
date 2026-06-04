import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: per-(user,roleplay) completion-attempt counter on the roleplay
 * history row. Drives the ROLEPLAY completion-coin idempotency key
 * `complete_roleplay:<user>:<roleplayId>:a<attempt>` so the +10/+30 reward
 * re-grants exactly-once after a roleplay reset (the reset UPDATEs this row, so
 * the counter survives). NOT NULL DEFAULT 1: existing rows backfill to their
 * first attempt.
 */
export class AddAttemptToHistoryRoleplayLivekit20260604150000 implements MigrationInterface {
  name = 'AddAttemptToHistoryRoleplayLivekit20260604150000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."history_roleplay_livekit"
      ADD COLUMN IF NOT EXISTS "attempt" integer NOT NULL DEFAULT 1
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."history_roleplay_livekit"
      DROP COLUMN IF EXISTS "attempt"
    `);
  }
}
