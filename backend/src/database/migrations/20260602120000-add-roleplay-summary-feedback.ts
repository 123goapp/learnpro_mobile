import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: store the RolePlay agent's end-of-session feedback
 * (highlights / errors / suggestions + self-assessed scores) so the Result
 * screen can show detailed feedback WITHOUT a second OpenAI call at read time.
 *
 * The agent already generates this in `end_roleplay` and ships it inside the
 * `lesson.completed` event — but that event is ephemeral and was never
 * persisted. Persisting it lets `getRoleplayResult` serve the feedback durably
 * (survives a missed event / a later revisit) and drop the redundant LLM call.
 *
 * Nullable → legacy sessions keep working (backend falls back to the old
 * OpenAI-generated comment when this column is empty).
 */
export class AddRoleplaySummaryFeedback20260602120000 implements MigrationInterface {
  name = 'AddRoleplaySummaryFeedback20260602120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."history_roleplay_livekit"
      ADD COLUMN IF NOT EXISTS "summaryFeedback" JSONB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."history_roleplay_livekit"
      DROP COLUMN IF EXISTS "summaryFeedback"
    `);
  }
}
