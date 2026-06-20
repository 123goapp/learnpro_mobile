import * as fs from 'fs';
import * as path from 'path';
import { AdminSupportChatService } from './admin-support-chat.service';
import { SupportSenderType } from '../entities/support-message.entity';

describe('AdminSupportChatService.deriveStatus', () => {
  const D = (s: string) => new Date(s);

  it('returns empty when no messages yet', () => {
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: null,
        lastSenderType: null,
        hasAdminMessage: false,
        adminLastSeenAt: null,
        adminClosedAt: null,
      }),
    ).toBe('empty');
  });

  it('returns answered when last sender is ADMIN', () => {
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T10:00:00Z'),
        lastSenderType: SupportSenderType.ADMIN,
        hasAdminMessage: true,
        adminLastSeenAt: null,
        adminClosedAt: null,
      }),
    ).toBe('answered');
  });

  it('returns new when USER sent and admin never replied + never seen', () => {
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T10:00:00Z'),
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: false,
        adminLastSeenAt: null,
        adminClosedAt: null,
      }),
    ).toBe('new');
  });

  it('returns in_progress when admin has SEEN the latest user message (no reply yet)', () => {
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T10:00:00Z'),
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: false,
        adminLastSeenAt: D('2026-06-17T10:05:00Z'),
        adminClosedAt: null,
      }),
    ).toBe('in_progress');
  });

  it('returns reopened when admin previously replied but has NOT seen the new user message', () => {
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T11:00:00Z'),
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: true,
        adminLastSeenAt: D('2026-06-17T10:30:00Z'), // trước lastMessageAt
        adminClosedAt: null,
      }),
    ).toBe('reopened');
  });

  it('returns in_progress even when admin previously replied — seen overrides reopened', () => {
    // Sau khi user reply lần nữa, admin đọc msg đó nhưng chưa trả lời.
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T11:00:00Z'),
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: true,
        adminLastSeenAt: D('2026-06-17T11:00:00Z'), // == lastMessageAt → đã đọc
        adminClosedAt: null,
      }),
    ).toBe('in_progress');
  });

  it('treats adminLastSeenAt exactly equal to lastMessageAt as seen', () => {
    const ts = D('2026-06-17T10:00:00Z');
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: ts,
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: false,
        adminLastSeenAt: ts,
        adminClosedAt: null,
      }),
    ).toBe('in_progress');
  });

  // ----- 'closed' (admin chủ động đóng) -----

  it("returns 'closed' when admin closed AFTER the last message (user 'Cảm ơn anh' case)", () => {
    // Admin reply lúc 10:00, user "Cảm ơn anh" lúc 10:05, admin đóng lúc 10:06.
    // Trước fix: rớt sang reopened. Sau fix: closed.
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T10:05:00Z'),
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: true,
        adminLastSeenAt: null,
        adminClosedAt: D('2026-06-17T10:06:00Z'),
      }),
    ).toBe('closed');
  });

  it("returns 'closed' when admin closed AT the same time as the last message", () => {
    const ts = D('2026-06-17T10:05:00Z');
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: ts,
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: true,
        adminLastSeenAt: null,
        adminClosedAt: ts,
      }),
    ).toBe('closed');
  });

  it('auto-reopens when user sends a NEW message after admin closed (no flag wipe needed)', () => {
    // Admin đóng 10:06, user gửi msg mới 10:30 → lastMessageAt > adminClosedAt
    // → rớt khỏi nhánh closed, fallback về reopened (admin từng reply).
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T10:30:00Z'),
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: true,
        adminLastSeenAt: null,
        adminClosedAt: D('2026-06-17T10:06:00Z'),
      }),
    ).toBe('reopened');
  });

  it("'closed' takes precedence over 'answered' (admin closed right after their own reply)", () => {
    // Admin reply 10:00, không có user msg sau, admin đóng 10:01.
    // adminClosedAt >= lastMessageAt → 'closed' (admin tự đóng vì biết user OK).
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T10:00:00Z'),
        lastSenderType: SupportSenderType.ADMIN,
        hasAdminMessage: true,
        adminLastSeenAt: null,
        adminClosedAt: D('2026-06-17T10:01:00Z'),
      }),
    ).toBe('closed');
  });

  it('ignores stale adminClosedAt that is BEFORE the latest message', () => {
    // Admin đóng tuần trước, user mở conversation lại bằng msg mới hôm nay.
    expect(
      AdminSupportChatService.deriveStatus({
        lastMessageAt: D('2026-06-17T10:00:00Z'),
        lastSenderType: SupportSenderType.USER,
        hasAdminMessage: false,
        adminLastSeenAt: null,
        adminClosedAt: D('2026-06-10T10:00:00Z'),
      }),
    ).toBe('new');
  });
});

describe('AdminSupportChatService.list — DB column safety (chống tái phát camelCase/snake_case)', () => {
  // Bug 2026-06-18: `profiles` join dùng `pr."userId"` (camelCase) → 500
  // `column pr.userId does not exist`. Bảng `profiles` dùng cột snake_case
  // `user_id`. Source-scan này khoá đúng cột để khỏi lặp lại lớp lỗi đã ghi §6.
  const src = fs.readFileSync(
    path.join(__dirname, 'admin-support-chat.service.ts'),
    'utf8',
  );

  it('joins profiles on snake_case user_id, NOT camelCase "userId"', () => {
    expect(src).toContain('LEFT JOIN profiles pr');
    expect(src).toContain('pr.user_id = c.user_id');
    expect(src).not.toContain('pr."userId"');
  });

  // Bug 2026-06-18: username chỉ hiện 8 ký tự UUID vì profiles.name NOT NULL
  // default '' → COALESCE(pr.name, ...) không bỏ qua chuỗi rỗng. Fix: NULLIF+TRIM
  // + fallback users.name → users.email (tái dùng JOIN `u` sẵn có). Khoá chuỗi
  // fallback để không ai gỡ về lại 1-nguồn.
  it('falls back through profiles.name → users.name → users.email before UUID', () => {
    expect(src).toContain("NULLIF(TRIM(pr.name), '')");
    expect(src).toContain("NULLIF(TRIM(u.name), '')");
    expect(src).toContain("NULLIF(TRIM(u.email), '')");
    expect(src).toContain('LEFT(c.user_id::text, 8)');
  });

  // 2026-06-18: 11/15 hội thoại rớt UUID là tài khoản ĐÃ XOÁ (orphaned — không
  // còn row users; support_conversations không có FK→users). Hiện nhãn rõ ràng
  // thay vì UUID để admin không tưởng lỗi.
  it('labels conversations whose user account was deleted (no users row)', () => {
    expect(src).toContain('WHEN u.id IS NULL THEN');
    expect(src).toContain('(Tài khoản đã xoá)');
  });

  // 2026-06-18: admin chủ động đóng hội thoại. Cột admin_closed_at được SELECT
  // và truyền vào deriveStatus để rớt nhánh 'closed'.
  it('selects admin_closed_at and threads it through deriveStatus', () => {
    expect(src).toContain('c.admin_closed_at AS admin_closed_at');
    expect(src).toContain('adminClosedAt: r.admin_closed_at');
  });

  it('exposes close() + reopen() that set/clear adminClosedAt', () => {
    expect(src).toContain('async close(conversationId: string)');
    expect(src).toContain('conv.adminClosedAt = new Date()');
    expect(src).toContain('async reopen(conversationId: string)');
    expect(src).toContain('conv.adminClosedAt = null');
  });

  // 2026-06-18: bug "lastSenderType luôn USER → không bao giờ ra answered".
  // Nguyên nhân: code cũ `r.last_admin_at === r.last_message_at` so 2 Date
  // object bằng `===`. node-postgres trả timestamptz = Date instance khác
  // reference dù cùng thời điểm → luôn false → mọi conv rớt USER.
  // Fix: SQL trả thẳng cờ boolean is_admin_last; JS đọc cờ, KHÔNG so Date.
  it('uses SQL flag is_admin_last instead of comparing Date objects in JS', () => {
    expect(src).toContain('AS is_admin_last');
    // T2c 2026-06-19: so 2 timestamp MESSAGE full-precision (last_admin_at vs
    // last_user_at), KHÔNG so với cột denormalized c.last_message_at (bị cắt
    // precision → `=`/`>=` sai).
    expect(src).toContain('s.last_admin_at > s.last_user_at');
    expect(src).not.toContain('s.last_admin_at = c.last_message_at');
    expect(src).toContain('r.is_admin_last === true');
    // Chống tái phát: KHÔNG được so sánh Date object bằng ===
    expect(src).not.toContain('r.last_admin_at === r.last_message_at');
  });
});
