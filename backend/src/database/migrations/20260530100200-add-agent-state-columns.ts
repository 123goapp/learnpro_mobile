import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAgentStateColumns20260530100200 implements MigrationInterface {
  name = 'AddAgentStateColumns20260530100200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."user_progress_history"
      ADD COLUMN IF NOT EXISTS "agentState" JSONB
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."history_roleplay_livekit"
      ADD COLUMN IF NOT EXISTS "agentState" JSONB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."user_progress_history"
      DROP COLUMN IF EXISTS "agentState"
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."history_roleplay_livekit"
      DROP COLUMN IF EXISTS "agentState"
    `);
  }
}
