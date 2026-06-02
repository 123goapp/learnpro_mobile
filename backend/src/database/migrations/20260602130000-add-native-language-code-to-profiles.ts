import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: persist the FE's native-language ISO code (e.g. "vi", "es",
 * "zh-Hans") used as the translate `targetLang`. Previously the FE sent it but
 * the backend had no column, so a profile reload (GET /profiles/user/:id) wiped
 * the in-memory value to nil and translate silently fell back to "en".
 *
 * Nullable, no backfill: existing rows keep NULL and the FE treats absence as
 * "en" exactly as before — so this changes no existing behaviour/contract.
 */
export class AddNativeLanguageCodeToProfiles20260602130000 implements MigrationInterface {
  name = 'AddNativeLanguageCodeToProfiles20260602130000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."profiles"
      ADD COLUMN IF NOT EXISTS "native_language_code" varchar(20)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."profiles"
      DROP COLUMN IF EXISTS "native_language_code"
    `);
  }
}
