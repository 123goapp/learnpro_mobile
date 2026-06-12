import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 2026-06-12: chốt FE gửi IANA Time Zone Identifier (user toàn cầu, DST + lệch
 * nửa giờ). IANA name có thể dài >20 ký tự (vd "America/Argentina/Buenos_Aires"
 * = 30) nhưng cột cũ là varchar(20) → sẽ lỗi/cắt. Nới lên varchar(64).
 */
export class WidenUserTimeZone20260612090000 implements MigrationInterface {
  name = 'WidenUserTimeZone20260612090000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ALTER COLUMN "time_zone" TYPE character varying(64)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ALTER COLUMN "time_zone" TYPE character varying(20)
    `);
  }
}
