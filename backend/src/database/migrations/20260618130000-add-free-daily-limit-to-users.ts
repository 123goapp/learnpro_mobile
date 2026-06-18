import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Giới hạn FREE 5'/NGÀY (additive) — ĐỘC LẬP với premium-trial 20'.
 * Counter giây/ngày + mốc reset TUYỆT ĐỐI (UTC, nửa đêm kế tiếp theo tz user) +
 * cờ limited + mốc chuyển trạng thái. Reset gate theo GIỜ SERVER → chống hack
 * đổi ngày/tz trên device. Tất cả nullable/default → không vỡ data cũ.
 */
export class AddFreeDailyLimitToUsers20260618130000 implements MigrationInterface {
  name = 'AddFreeDailyLimitToUsers20260618130000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
        ADD COLUMN IF NOT EXISTS "free_daily_used_seconds" integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "free_daily_reset_at" timestamptz NULL,
        ADD COLUMN IF NOT EXISTS "free_daily_limited" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "free_daily_limited_at" timestamptz NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
        DROP COLUMN IF EXISTS "free_daily_used_seconds",
        DROP COLUMN IF EXISTS "free_daily_reset_at",
        DROP COLUMN IF EXISTS "free_daily_limited",
        DROP COLUMN IF EXISTS "free_daily_limited_at"
    `);
  }
}
