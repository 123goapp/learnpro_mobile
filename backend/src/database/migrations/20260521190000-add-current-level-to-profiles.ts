import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCurrentLevelToProfiles20260521190000 implements MigrationInterface {
  name = 'AddCurrentLevelToProfiles20260521190000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."profiles"
      ADD COLUMN IF NOT EXISTS "current_level" "public"."level_enum"
    `);

    await queryRunner.query(`
      UPDATE "public"."profiles"
      SET "current_level" = "level"
      WHERE "current_level" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."profiles"
      DROP COLUMN IF EXISTS "current_level"
    `);
  }
}
