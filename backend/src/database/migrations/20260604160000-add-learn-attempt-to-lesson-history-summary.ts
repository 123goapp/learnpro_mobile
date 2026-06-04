import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: per-(user,bundle) LEARN-tab completion-attempt counter.
 *
 * The LEARN source rows (`user_progress_history`) are DELETED on reset, so the
 * learn attempt cannot live there. This bundle-level row survives every reset.
 * Because `lesson_history_summary.lessonId` == bundle id == `learningLessonId`
 * (verified 1:1 in prod), it keys the LEARN completion-coin idempotency string
 * `complete_learn:<user>:<learningLessonId>:a<attempt>` so the +5 reward
 * re-grants exactly-once after a learn reset.
 *
 * NOT NULL DEFAULT 1: existing rows backfill to their first attempt — no change
 * for already-rewarded lessons.
 */
export class AddLearnAttemptToLessonHistorySummary20260604160000
  implements MigrationInterface
{
  name = 'AddLearnAttemptToLessonHistorySummary20260604160000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lesson_history_summary"
      ADD COLUMN IF NOT EXISTS "learnAttempt" integer NOT NULL DEFAULT 1
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."lesson_history_summary"
      DROP COLUMN IF EXISTS "learnAttempt"
    `);
  }
}
