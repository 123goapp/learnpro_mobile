import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Additive: admin chủ động đóng hội thoại (vd user chỉ "Cảm ơn anh" sau khi
 * được trả lời — hiện tại taxonomy rớt sang 'reopened' = sai semantics).
 *
 * Nullable, default NULL. Status `closed` derive khi
 * `admin_closed_at >= last_message_at`. User gửi message mới sau đó tự re-open
 * vì `last_message_at > admin_closed_at` → fallback về new/reopened.
 * Không cần xoá flag — so sánh theo thời gian.
 *
 * FE iOS=0 (cột mới, app cũ bỏ qua field lạ).
 */
export class AddAdminClosedAtToSupportConversations20260618120000
  implements MigrationInterface
{
  name = 'AddAdminClosedAtToSupportConversations20260618120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."support_conversations"
      ADD COLUMN IF NOT EXISTS "admin_closed_at" timestamptz
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "public"."support_conversations"
      DROP COLUMN IF EXISTS "admin_closed_at"
    `);
  }
}
