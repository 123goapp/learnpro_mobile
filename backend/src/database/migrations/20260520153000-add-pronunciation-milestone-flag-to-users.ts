import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPronunciationMilestoneFlagToUsers20260520153000 implements MigrationInterface {
  name = 'AddPronunciationMilestoneFlagToUsers20260520153000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
ALTER TABLE users
ADD COLUMN IF NOT EXISTS is_pronunciation_milestone_rewarded boolean NOT NULL DEFAULT false;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
ALTER TABLE users
DROP COLUMN IF EXISTS is_pronunciation_milestone_rewarded;
    `);
  }
}
