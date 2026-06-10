import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: gán giọng OpenAI TTS riêng cho từng scenario tab RolePlay (file
 * "ID voice Model_Roleplay_V2.0" — cột "ID voice của OpenAI TTS", vd sage/echo/
 * coral...). RolePlay KHÔNG dùng ElevenLabs nên chỉ lưu giọng OpenAI.
 *
 * Nullable, không đổi hành vi: response spread cả entity (`...roleplay`) nên cột
 * tự nổi lên sau redeploy. Chỉ 368 dòng typeLearning='ROLEPLAY' có data; LEARNING
 * per-lesson + CUSTOM giữ NULL (agent fallback giọng mặc định cfg.openai_tts_voice).
 */
export class AddOpenaiVoiceToRoleplay20260610120000 implements MigrationInterface {
  name = 'AddOpenaiVoiceToRoleplay20260610120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."roleplay"
      ADD COLUMN IF NOT EXISTS "openai_voice" varchar
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."roleplay"
      DROP COLUMN IF EXISTS "openai_voice"
    `);
  }
}
