import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTypeToFreetalkHistory20260520140000 implements MigrationInterface {
  name = 'AddTypeToFreetalkHistory20260520140000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'freetalk_histories_type_enum'
  ) THEN
    CREATE TYPE freetalk_histories_type_enum AS ENUM ('freetalk', 'translate');
  END IF;
END $$;
    `);

    await queryRunner.query(`
ALTER TABLE freetalk_histories
ADD COLUMN IF NOT EXISTS type freetalk_histories_type_enum NOT NULL DEFAULT 'freetalk';
    `);

    await queryRunner.query(`
CREATE INDEX IF NOT EXISTS idx_freetalk_history_user_type_updated
ON freetalk_histories (user_id, type, updated_at);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DROP INDEX IF EXISTS idx_freetalk_history_user_type_updated;
    `);

    await queryRunner.query(`
ALTER TABLE freetalk_histories
DROP COLUMN IF EXISTS type;
    `);

    await queryRunner.query(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'freetalk_histories_type_enum'
  ) THEN
    DROP TYPE freetalk_histories_type_enum;
  END IF;
END $$;
    `);
  }
}
