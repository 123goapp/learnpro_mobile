/**
 * 2026-06-23 — Bug [`unreadAdminMessages` (getProfileSettings) LUÔN 0 dù admin đã trả lời].
 *
 * `countUnreadAdminMessages` đếm support_messages (senderType=ADMIN, isSeenByUser=false). Entity
 * default isSeenByUser=false + admin reply tạo message với false (đúng). NHƯNG admin controller
 * `GET conversations/:id/messages` gọi CHUNG `SupportChatService.getConversationMessages`, mà hàm
 * này mark MỌI admin message → isSeenByUser=true. → Admin mở thread (đọc/trả lời) tự đánh dấu CHÍNH
 * tin admin là "user đã xem" → count=0. Verify DB: 24/24 admin message đều is_seen_by_user=true.
 *
 * Fix: thêm cờ `markSeenByUser` (default true cho user-side) + GATE update; admin controller truyền
 * false. → tin admin chỉ thành "seen" khi CHÍNH USER mở hội thoại (support-chat.controller).
 *
 * Source-lock (DB-heavy + side-effect update → scan source, như admin-support-chat.service.spec).
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'support-chat.service.ts'), 'utf8');
const ADMIN_CTRL = fs.readFileSync(
  path.join(__dirname, '../controllers/admin-support-chat.controller.ts'),
  'utf8',
);
const USER_CTRL = fs.readFileSync(
  path.join(__dirname, '../controllers/support-chat.controller.ts'),
  'utf8',
);

describe('Support unread — admin xem thread KHÔNG mark seen-by-user (Bug 2026-06-23)', () => {
  it('service: getConversationMessages có cờ markSeenByUser=true + GATE update isSeenByUser', () => {
    expect(SVC).toContain('markSeenByUser = true');
    expect(SVC).toContain('if (markSeenByUser)');
  });

  it('admin controller: truyền markSeenByUser=false (admin xem KHÔNG mark seen)', () => {
    expect(ADMIN_CTRL).toContain('getConversationMessages(conversationId, query, false)');
  });

  it('user controller: GIỮ default (mark seen khi CHÍNH user mở) — KHÔNG truyền false', () => {
    expect(USER_CTRL).toContain('getConversationMessages(conversationId, query)');
    expect(USER_CTRL).not.toContain('getConversationMessages(conversationId, query, false)');
  });
});
