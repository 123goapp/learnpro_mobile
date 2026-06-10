import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Premium-trial theo thời lượng (additive): cộng dồn giây học với AI trong cửa
 * sổ trial; đủ PREMIUM_TRIAL_SECONDS (mặc định 1200=20') → premium_trial_used=true.
 */
export class AddPremiumTrialUsedSeconds20260609060000 implements MigrationInterface {
  name = 'AddPremiumTrialUsedSeconds20260609060000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users"
      ADD COLUMN IF NOT EXISTS "premium_trial_used_seconds" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."users" DROP COLUMN IF EXISTS "premium_trial_used_seconds"
    `);
  }
}
