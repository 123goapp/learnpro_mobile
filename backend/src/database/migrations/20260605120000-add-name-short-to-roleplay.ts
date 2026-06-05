import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: persist the RolePlay v2 material's "Scenario Name short (EN)"
 * (e.g. "Meet & Greet" vs the full "Meet Someone New at a Welcome Event") as a
 * compact display label on `roleplay`.
 *
 * Nullable, no behaviour change: the full `name` remains the canonical title and
 * every existing response keeps working. The list/detail responses spread the
 * whole entity (`...roleplay`), so the new column surfaces automatically once
 * the backend is redeployed with the updated entity — no DTO/contract removal.
 * Rows outside the RolePlay-tab material (LEARNING per-lesson roleplays, CUSTOM)
 * keep NULL.
 */
export class AddNameShortToRoleplay20260605120000 implements MigrationInterface {
  name = 'AddNameShortToRoleplay20260605120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."roleplay"
      ADD COLUMN IF NOT EXISTS "nameShort" varchar
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."roleplay"
      DROP COLUMN IF EXISTS "nameShort"
    `);
  }
}
