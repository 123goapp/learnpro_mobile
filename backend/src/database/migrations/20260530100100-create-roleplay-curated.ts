import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRoleplayCurated20260530100100 implements MigrationInterface {
  name = 'CreateRoleplayCurated20260530100100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."roleplay_curated" (
        "id" SERIAL PRIMARY KEY,
        "roleplayId" INT NOT NULL,
        "taskHints" JSONB,
        "openingVariants" JSONB,
        "successCriteria" JSONB,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT "uq_roleplay_curated_roleplay" UNIQUE ("roleplayId"),
        CONSTRAINT "fk_roleplay_curated_roleplay"
          FOREIGN KEY ("roleplayId")
          REFERENCES "public"."roleplay"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_roleplay_curated_roleplay"
        ON "public"."roleplay_curated" ("roleplayId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "public"."roleplay_curated"
    `);
  }
}
