import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTimeZoneToUsers20260521173000 implements MigrationInterface {
  name = 'AddTimeZoneToUsers20260521173000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD COLUMN IF NOT EXISTS "time_zone" character varying(20)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      DROP COLUMN IF EXISTS "time_zone"
    `);
  }
}
