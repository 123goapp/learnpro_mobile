import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: create `ai_token_usage` for the dashboard "Chi phí AI".
 * HANDOFF_LEARNPRO_token_usage_instrument.md v3 PHẦN 1 (6 sources).
 *
 * Idempotent (`IF NOT EXISTS`) so it is safe to apply by hand on DEV (no
 * `migrations` table — §6) AND via `migration:run` on PROD. After creation:
 * `GRANT SELECT ON ai_token_usage TO dashboard_ro;` (run separately).
 *
 * `kind` distinguishes a multi-dimension agent-session row ('agent') from a
 * single-dimension request row ('llm'/'tts'/'stt'/'azure'). `request_count`
 * lets a high-volume writer batch N requests into one row.
 */
export class CreateAiTokenUsage20260620140000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS ai_token_usage (
        id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id               varchar,
        feature               varchar NOT NULL,
        kind                  varchar NOT NULL DEFAULT 'agent',
        lesson_id             int,
        conversation_id       varchar,
        llm_model             varchar,
        llm_prompt_tokens     int  NOT NULL DEFAULT 0,
        llm_completion_tokens int  NOT NULL DEFAULT 0,
        llm_cached_tokens     int  NOT NULL DEFAULT 0,
        tts_model             varchar,
        tts_characters        int  NOT NULL DEFAULT 0,
        stt_model             varchar,
        stt_audio_seconds     double precision NOT NULL DEFAULT 0,
        request_count         int  NOT NULL DEFAULT 1,
        session_started_at    timestamptz,
        created_at            timestamptz NOT NULL DEFAULT now()
      );
    `);
    // Idempotent ADD COLUMN for envs where an older (v2) table already exists.
    await queryRunner.query(
      `ALTER TABLE ai_token_usage ADD COLUMN IF NOT EXISTS kind varchar NOT NULL DEFAULT 'agent';`,
    );
    await queryRunner.query(
      `ALTER TABLE ai_token_usage ADD COLUMN IF NOT EXISTS request_count int NOT NULL DEFAULT 1;`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_ai_token_usage_created_at ON ai_token_usage (created_at);`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_ai_token_usage_feature ON ai_token_usage (feature);`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_ai_token_usage_kind ON ai_token_usage (kind);`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS ai_token_usage;`);
  }
}
