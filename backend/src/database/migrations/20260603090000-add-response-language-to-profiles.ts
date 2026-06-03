import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: persist the per-user Tutor SPEAKING/TEACHING language
 * ("Ngôn ngữ của gia sư" on the Learning settings sheet) as a FREE-FORM
 * string. The FE language picker offers ~50 languages as display names
 * (e.g. "Vietnamese (Tiếng Việt)"), so this is intentionally a plain
 * varchar — NOT the strict `response_language_enum` (EN/ES/FR/DE/TH) used by
 * Character. It is distinct from `native_language` (the TRANSLATION language).
 *
 * Nullable, no backfill: existing rows keep NULL and the agent-context layer
 * DEFAULTS the tutor language to `native_language` when this is absent — so
 * this changes no existing behaviour/contract.
 */
export class AddResponseLanguageToProfiles20260603090000 implements MigrationInterface {
  name = 'AddResponseLanguageToProfiles20260603090000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."profiles"
      ADD COLUMN IF NOT EXISTS "response_language" varchar(50)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."profiles"
      DROP COLUMN IF EXISTS "response_language"
    `);
  }
}
