import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: pin a per-tutor OpenAI gpt-4o-mini-tts voice
 * (`characters.openai_voice`). Used by agent-context `resolveTutorTts` as
 * (a) the voice when the tutor runs on OpenAI (non-premium), and (b) the
 * FALLBACK voice when ElevenLabs fails / runs out of quota (FallbackAdapter
 * in the LearnPath/FreeTalk/DemoLearning agents).
 *
 * Nullable, no hard backfill required: rows left NULL fall back to a
 * gender-derived voice in `resolveTutorOpenAiVoice` — so behaviour is safe
 * even before the seed UPDATE runs. Valid values: alloy/ash/ballad/coral/
 * echo/fable/nova/onyx/sage/shimmer/verse.
 */
export class AddOpenAiVoiceToCharacters20260614150000
  implements MigrationInterface
{
  name = 'AddOpenAiVoiceToCharacters20260614150000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."characters"
      ADD COLUMN IF NOT EXISTS "openai_voice" varchar(40)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."characters"
      DROP COLUMN IF EXISTS "openai_voice"
    `);
  }
}
