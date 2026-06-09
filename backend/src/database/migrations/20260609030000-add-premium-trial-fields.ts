import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Premium-trial feature (additive, backward-compatible).
 *
 * characters:
 *  - unlock_type (enum FREE/PREMIUM/COIN, default COIN) — loại unlock tutor.
 *  - code_elevenlab_voice (varchar, nullable) — mã voice ElevenLabs; 'OpenAI_TTS'/null
 *    ⇒ agent dùng OpenAI TTS, mã thật ⇒ ElevenLabs.
 *  - trial_first_time (bool, default false) — tutor mở sẵn trong phiên trial lần đầu.
 *
 * users:
 *  - premium_trial_active (bool, default false) — đang trong phiên dùng thử Premium
 *    (lần mở app đầu tiên). Mở app lần 2+ ⇒ false.
 *  - premium_trial_used (bool, default false) — đã đi qua phiên trial đầu chưa
 *    (để FE biết downgraded → popup).
 *
 * Mọi cột đều có default / nullable ⇒ không vỡ dữ liệu cũ, không đổi shape contract.
 * Seed giá trị tutor (PREMIUM Lina/Noah/Milo, FREE Ava, COIN còn lại + voice ID)
 * chạy ở script seed riêng, không nằm trong migration này.
 */
export class AddPremiumTrialFields20260609030000 implements MigrationInterface {
  name = 'AddPremiumTrialFields20260609030000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // enum type (idempotent)
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'character_unlock_type_enum') THEN
          CREATE TYPE "public"."character_unlock_type_enum" AS ENUM ('FREE', 'PREMIUM', 'COIN');
        END IF;
      END
      $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."characters"
      ADD COLUMN IF NOT EXISTS "unlock_type" "public"."character_unlock_type_enum" NOT NULL DEFAULT 'COIN'
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."characters"
      ADD COLUMN IF NOT EXISTS "code_elevenlab_voice" varchar(120)
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."characters"
      ADD COLUMN IF NOT EXISTS "trial_first_time" boolean NOT NULL DEFAULT false
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD COLUMN IF NOT EXISTS "premium_trial_active" boolean NOT NULL DEFAULT false
    `);
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD COLUMN IF NOT EXISTS "premium_trial_used" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "public"."users" DROP COLUMN IF EXISTS "premium_trial_used"`);
    await queryRunner.query(`ALTER TABLE "public"."users" DROP COLUMN IF EXISTS "premium_trial_active"`);
    await queryRunner.query(`ALTER TABLE "public"."characters" DROP COLUMN IF EXISTS "trial_first_time"`);
    await queryRunner.query(`ALTER TABLE "public"."characters" DROP COLUMN IF EXISTS "code_elevenlab_voice"`);
    await queryRunner.query(`ALTER TABLE "public"."characters" DROP COLUMN IF EXISTS "unlock_type"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."character_unlock_type_enum"`);
  }
}
