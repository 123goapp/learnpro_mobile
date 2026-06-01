import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLearningContentCurated20260530100000 implements MigrationInterface {
  name = 'CreateLearningContentCurated20260530100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."learning_content_curated" (
        "id" SERIAL PRIMARY KEY,
        "lessonId" INT NOT NULL,
        "fillBlankQuestions" JSONB,
        "warmupScript" JSONB,
        "vocabTeachingNotes" JSONB,
        "grammarExamplesExtended" JSONB,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT "uq_learning_content_curated_lesson" UNIQUE ("lessonId"),
        CONSTRAINT "fk_learning_content_curated_lesson"
          FOREIGN KEY ("lessonId")
          REFERENCES "public"."learning_lesson"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_learning_content_curated_lesson"
        ON "public"."learning_content_curated" ("lessonId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "public"."learning_content_curated"
    `);
  }
}
