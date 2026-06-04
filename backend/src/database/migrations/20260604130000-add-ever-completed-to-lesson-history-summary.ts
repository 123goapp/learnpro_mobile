import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: sticky unlock high-water-mark on the bundle-level progress row.
 *
 * `everCompleted` is set true the first time a lesson reaches 100% and is NEVER
 * cleared by a reset. The Home/learning listing reads it to keep a
 * previously-completed lesson reported as completed (completionPercentage=100)
 * even after its progress rows are wiped — so resetting an EARLIER lesson can no
 * longer re-lock LATER lessons the user already unlocked (sequential-unlock is
 * one-way).
 *
 * NOT NULL DEFAULT false: existing rows backfill to false. We then backfill true
 * for rows already at 100% (completionStatus true OR completionPercentage>=100)
 * so users who already unlocked lessons keep them unlocked. FE-impact=0: the app
 * still locks purely on completionPercentage==0.
 */
export class AddEverCompletedToLessonHistorySummary20260604130000
  implements MigrationInterface
{
  name = 'AddEverCompletedToLessonHistorySummary20260604130000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lesson_history_summary"
      ADD COLUMN IF NOT EXISTS "everCompleted" boolean NOT NULL DEFAULT false
    `);
    // Backfill: any lesson already completed stays unlocked after future resets.
    await queryRunner.query(`
      UPDATE "public"."lesson_history_summary"
      SET "everCompleted" = true
      WHERE "completionStatus" = true
         OR "completionPercentage" >= 100
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lesson_history_summary"
      DROP COLUMN IF EXISTS "everCompleted"
    `);
  }
}
