import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixRankHistoryPrimaryKey20260512000000 implements MigrationInterface {
  name = 'FixRankHistoryPrimaryKey20260512000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
CREATE EXTENSION IF NOT EXISTS pgcrypto;
    `);

    await queryRunner.query(`
DO $$
DECLARE
  pk_name text;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_name = 'rank_history'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_name = 'rank_history'
        AND column_name = 'id'
    ) THEN
      ALTER TABLE rank_history ADD COLUMN id uuid DEFAULT gen_random_uuid();
      UPDATE rank_history SET id = gen_random_uuid() WHERE id IS NULL;
      ALTER TABLE rank_history ALTER COLUMN id SET NOT NULL;
    END IF;

    SELECT conname
    INTO pk_name
    FROM pg_constraint
    WHERE conrelid = 'rank_history'::regclass
      AND contype = 'p'
    LIMIT 1;

    IF pk_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE rank_history DROP CONSTRAINT %I', pk_name);
    END IF;

    ALTER TABLE rank_history ADD CONSTRAINT pk_rank_history_id PRIMARY KEY (id);
  END IF;
END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_name = 'rank_history'
  ) THEN
    DELETE FROM rank_history a
    USING rank_history b
    WHERE a.user_id = b.user_id
      AND a.created_at < b.created_at;

    IF EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conname = 'pk_rank_history_id'
    ) THEN
      ALTER TABLE rank_history DROP CONSTRAINT pk_rank_history_id;
    END IF;

    ALTER TABLE rank_history ADD CONSTRAINT rank_history_pkey PRIMARY KEY (user_id);

    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_name = 'rank_history'
        AND column_name = 'id'
    ) THEN
      ALTER TABLE rank_history DROP COLUMN id;
    END IF;
  END IF;
END $$;
    `);
  }
}
