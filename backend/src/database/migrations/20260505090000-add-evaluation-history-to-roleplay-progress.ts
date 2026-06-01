import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEvaluationHistoryToRoleplayProgress20260505090000 implements MigrationInterface {
  name = 'AddEvaluationHistoryToRoleplayProgress20260505090000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'progress_roleplay_livekit'
      AND column_name = 'evaluationHistoryId'
  ) THEN
    ALTER TABLE progress_roleplay_livekit ADD COLUMN "evaluationHistoryId" uuid;
  END IF;
END $$;
    `);

    await queryRunner.query(`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_progress_roleplay_evaluation_history'
  ) THEN
    ALTER TABLE progress_roleplay_livekit
    ADD CONSTRAINT fk_progress_roleplay_evaluation_history
    FOREIGN KEY ("evaluationHistoryId")
    REFERENCES evaluation_histories(id)
    ON DELETE SET NULL;
  END IF;
END $$;
    `);

    await queryRunner.query(`
CREATE INDEX IF NOT EXISTS idx_progress_roleplay_evaluation_history
ON progress_roleplay_livekit ("evaluationHistoryId");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DROP INDEX IF EXISTS idx_progress_roleplay_evaluation_history;
    `);

    await queryRunner.query(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_progress_roleplay_evaluation_history'
  ) THEN
    ALTER TABLE progress_roleplay_livekit
    DROP CONSTRAINT fk_progress_roleplay_evaluation_history;
  END IF;
END $$;
    `);

    await queryRunner.query(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'progress_roleplay_livekit'
      AND column_name = 'evaluationHistoryId'
  ) THEN
    ALTER TABLE progress_roleplay_livekit DROP COLUMN "evaluationHistoryId";
  END IF;
END $$;
    `);
  }
}
