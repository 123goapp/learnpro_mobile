import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: per-(user,speak) completion-attempt counter on the speak progress
 * row. Drives the SPEAK completion-coin idempotency key
 * `complete_speak:<user>:<speakId>:a<attempt>` so the +5 reward re-grants
 * exactly-once after a speak reset (the reset UPDATEs this row, so the counter
 * survives). NOT NULL DEFAULT 1: existing rows backfill to their first attempt.
 */
export class AddAttemptToProgressSpeak20260604140000 implements MigrationInterface {
  name = 'AddAttemptToProgressSpeak20260604140000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."progress_speak"
      ADD COLUMN IF NOT EXISTS "attempt" integer NOT NULL DEFAULT 1
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."progress_speak"
      DROP COLUMN IF EXISTS "attempt"
    `);
  }
}
