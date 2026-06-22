import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 2026-06-22 — Milestone "đạt điểm TỔNG (overallScore Home) >= 90 lần đầu" → +20 coin.
 *
 * Sửa bug: milestone cũ trigger theo điểm PHÁT ÂM (dimension) > 80 → source
 * `pronunciation_milestone_80` = +80 coin, KHÔNG khớp thiết kế "đạt 90 điểm tổng → +20".
 *
 * ADDITIVE (§1.2): thêm source coin `score_milestone_90` + cờ one-time
 * `users.is_total_score_milestone_rewarded`. GIỮ NGUYÊN source/cờ pronunciation cũ +
 * mọi row coin_transactions lịch sử (không xoá/đổi).
 *
 * ⚠️ `ALTER TYPE ... ADD VALUE` KHÔNG chạy trong transaction block (Postgres) → khi
 * deploy áp TRỰC TIẾP qua psql (ngoài transaction), không qua migration runner
 * transactional. (DEV/PROD project này áp ALTER trực tiếp — xem §6 deploy playbook.)
 */
export class AddScoreMilestone9020260622170000 implements MigrationInterface {
  name = 'AddScoreMilestone9020260622170000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE coin_tx_source_enum ADD VALUE IF NOT EXISTS 'score_milestone_90';`,
    );
    await queryRunner.query(`
ALTER TABLE users
ADD COLUMN IF NOT EXISTS is_total_score_milestone_rewarded boolean NOT NULL DEFAULT false;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Postgres KHÔNG hỗ trợ DROP một enum value → giữ 'score_milestone_90'.
    await queryRunner.query(
      `ALTER TABLE users DROP COLUMN IF EXISTS is_total_score_milestone_rewarded;`,
    );
  }
}
