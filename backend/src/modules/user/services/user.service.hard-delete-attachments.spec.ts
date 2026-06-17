/**
 * Regression (2026-06-17) — [Profile] "Xóa tài khoản" (DELETE /users/:id/hard-delete)
 * trả 500 → user KHÔNG xoá được tài khoản. Log Server B:
 *   [hardDelete] failed code=23503 msg=update or delete on table "support_messages"
 *   violates foreign key constraint on table "support_message_attachments".
 *
 * Nguyên nhân: bảng MỚI `support_message_attachments` (ảnh đính kèm support-chat,
 * 2026-06-16) có FK `message_id → support_messages` KHÔNG cascade. hardDelete xoá
 * `support_messages` mà KHÔNG xoá attachments trước → 23503 → rollback toàn bộ.
 * Bảng này KHÔNG có cột userId/user_id nên vòng lặp metadata bỏ qua.
 *
 * Fix: xoá `support_message_attachments` (scope theo support_messages của user)
 * TRƯỚC khi xoá `support_messages`.
 *
 * Source-lock (hardDelete dùng raw SQL + queryRunner DI-nặng → quét source).
 */
import * as fs from 'fs';
import * as path from 'path';

describe('hardDelete xoá support_message_attachments trước support_messages (regression)', () => {
  const SVC = fs.readFileSync(path.join(__dirname, 'user.service.ts'), 'utf8');

  it('Có DELETE support_message_attachments theo support_messages của user', () => {
    expect(SVC).toContain('DELETE FROM support_message_attachments WHERE message_id IN');
    // scope đúng user qua support_messages ⋈ support_conversations
    expect(SVC).toMatch(/support_message_attachments[\s\S]*?FROM support_messages m[\s\S]*?JOIN support_conversations c[\s\S]*?c\.user_id = \$1/);
  });

  it('Xoá attachments ĐỨNG TRƯỚC xoá support_messages (thứ tự FK đúng)', () => {
    const idxAttach = SVC.indexOf('DELETE FROM support_message_attachments');
    const idxMessages = SVC.indexOf('DELETE FROM support_messages WHERE conversation_id');
    expect(idxAttach).toBeGreaterThan(0);
    expect(idxMessages).toBeGreaterThan(0);
    expect(idxAttach < idxMessages).toBe(true);
  });

  it('Vẫn giữ thứ tự messages → conversations', () => {
    const idxMessages = SVC.indexOf('DELETE FROM support_messages WHERE conversation_id');
    const idxConv = SVC.indexOf('DELETE FROM support_conversations WHERE user_id');
    expect(idxMessages > 0 && idxMessages < idxConv).toBe(true);
  });
});
