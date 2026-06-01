import { MigrationInterface, QueryRunner } from 'typeorm';

export class AlterTrackingUserIdToUuid20260521160000 implements MigrationInterface {
  name = 'AlterTrackingUserIdToUuid20260521160000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."time_connect_livekit"
      ALTER COLUMN "user_id" TYPE uuid
      USING "user_id"::uuid
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."time_response_livekit"
      ALTER COLUMN "user_id" TYPE uuid
      USING "user_id"::uuid
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."time_response_livekit"
      ALTER COLUMN "user_id" TYPE character varying
      USING "user_id"::text
    `);

    await queryRunner.query(`
      ALTER TABLE "public"."time_connect_livekit"
      ALTER COLUMN "user_id" TYPE character varying
      USING "user_id"::text
    `);
  }
}
