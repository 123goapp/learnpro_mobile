import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 2026-06-14 (Mục 1 audit): bảng snapshot tổng điểm Home per-level tại ranh giới
 * phiên (lúc xem màn Kết quả) → tính delta "↑N/↓N" ĐÚNG = tổng hiện tại − tổng
 * phiên trước. Additive: chỉ THÊM bảng mới, không đụng dữ liệu cũ.
 */
export class CreateUserLevelScoreSnapshot20260614120000 implements MigrationInterface {
  name = 'CreateUserLevelScoreSnapshot20260614120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_level_score_snapshot" (
        "user_id"     character varying NOT NULL,
        "level"       integer NOT NULL,
        "total_score" double precision NOT NULL DEFAULT 0,
        "total_delta" double precision,
        "updated_at"  timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_user_level_score_snapshot" PRIMARY KEY ("user_id", "level")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "user_level_score_snapshot"`);
  }
}
