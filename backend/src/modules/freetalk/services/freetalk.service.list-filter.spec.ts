/**
 * 2026-06-18 — Bug [FreeTalk lịch sử] hội thoại ẢO bị lưu/hiện.
 *
 * BE tạo conversation ở MỖI lần mint token không kèm lessonId → FE mint trùng
 * (race reconnect) đẻ orphan 0-message; thêm case "AI nói câu mở đầu rồi thoát"
 * (0 lượt user). `listConversations` trước đó trả CẢ phantom → client thấy, rồi
 * agent discard xóa sau → LỆCH (không remove được).
 *
 * Fix ①: listConversations CHỈ trả conversation có ≥1 lượt USER
 * (EXISTS progress_freetalk "userType"='user'). Chặn phantom ở tầng hiển thị,
 * bất kể timing xóa. (② idempotent bootstrap bỏ — hệ thống tự dọn orphan rồi.)
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'freetalk.service.ts'), 'utf8');
const LIST = SVC.slice(
  SVC.indexOf('async listConversations'),
  SVC.indexOf('async getConversationDetail'),
);

describe('FreetalkService.listConversations — lọc hội thoại ảo (0 lượt user)', () => {
  it('có EXISTS progress_freetalk theo userType=user trong listConversations', () => {
    expect(LIST).toContain('EXISTS');
    expect(LIST).toContain('progress_freetalk');
    expect(LIST).toContain('pf.history_id = history.id');
    // userType camelCase PHẢI quote (gotcha naming-strategy)
    expect(LIST).toContain('pf."userType" = \'user\'');
  });

  it('giữ nguyên filter userId + type sẵn có', () => {
    expect(LIST).toContain("history.userId = :userId");
    expect(LIST).toContain("history.type = :type");
  });
});
