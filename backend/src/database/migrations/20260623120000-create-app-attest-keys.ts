import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 2026-06-23 — Bảng khóa App Attest (mục 3 security audit). ADDITIVE (bảng mới).
 */
export class CreateAppAttestKeys20260623120000 implements MigrationInterface {
  name = 'CreateAppAttestKeys20260623120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
CREATE TABLE IF NOT EXISTS app_attest_keys (
  key_id      varchar(255) PRIMARY KEY,
  user_id     varchar      NOT NULL,
  public_key  text         NOT NULL,
  sign_count  bigint       NOT NULL DEFAULT 0,
  env         varchar(20),
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now()
);`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_app_attest_user ON app_attest_keys (user_id);`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS app_attest_keys;`);
  }
}
