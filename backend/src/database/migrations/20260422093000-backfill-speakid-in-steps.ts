import { MigrationInterface, QueryRunner } from 'typeorm';

export class BackfillSpeakIdInSteps20260422093000 implements MigrationInterface {
  name = 'BackfillSpeakIdInSteps20260422093000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'speak_steps' AND column_name = 'speakId'
  ) THEN
    ALTER TABLE speak_steps ADD COLUMN "speakId" integer;
  END IF;
END $$;
    `);

    await queryRunner.query(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'speak_steps' AND column_name = 'speakSessionId'
  ) THEN
    UPDATE speak_steps ss
    SET "speakId" = s."speakId"
    FROM speak_sessions s
    WHERE ss."speakSessionId" = s.id
      AND ss."speakId" IS NULL;
  ELSIF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'speak_steps' AND column_name = 'speak_session_id'
  ) THEN
    UPDATE speak_steps ss
    SET "speakId" = s."speakId"
    FROM speak_sessions s
    WHERE ss.speak_session_id = s.id
      AND ss."speakId" IS NULL;
  END IF;
END $$;
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // no-op (data backfill)
  }
}
