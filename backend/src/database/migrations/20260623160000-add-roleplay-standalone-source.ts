import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 2026-06-23 — Thêm enum value `standalone_roleplay_completed` cho `coin_tx_source_enum`
 * (tách RolePlay bottom-bar/My RolePlay khỏi RolePlay LearnPath trong Coin History). ADDITIVE.
 * ⚠️ Tên RÕ RÀNG để phân biệt với `complete_lesson_roleplay`. FE update CoinSourceType (History + query).
 *
 * ⚠️ `ALTER TYPE ... ADD VALUE` KHÔNG chạy trong transaction block (Postgres) → khi deploy phải
 * áp TRỰC TIẾP bằng psql TRƯỚC khi bring-up backend:
 *   ALTER TYPE coin_tx_source_enum ADD VALUE IF NOT EXISTS 'standalone_roleplay_completed';
 * (DEV đã có 'complete_roleplay_standalone' từ bản đầu → RENAME VALUE sang 'standalone_roleplay_completed'.)
 */
export class AddRoleplayStandaloneSource20260623160000 implements MigrationInterface {
  name = 'AddRoleplayStandaloneSource20260623160000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE coin_tx_source_enum ADD VALUE IF NOT EXISTS 'standalone_roleplay_completed';`,
    );
  }

  public async down(): Promise<void> {
    // Postgres KHÔNG hỗ trợ DROP một enum value → giữ 'standalone_roleplay_completed'.
  }
}
