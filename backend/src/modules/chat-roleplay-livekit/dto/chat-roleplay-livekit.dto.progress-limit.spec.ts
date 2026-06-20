/**
 * 2026-06-19 — Bug [RolePlay resume mất tin nhắn].
 *
 * FE `.getRoleplayHistory` chỉ gửi userId+lessonId (KHÔNG page/limit). Backend
 * `getProgress` lấy `take(limit)` lượt MỚI NHẤT (ORDER BY createdAt DESC). Với
 * default cũ = 10, hội thoại RolePlay > 10 lượt bị MẤT lượt cũ khi vào lại (FE
 * load 1 trang, không paginate). Nâng default `GetProgressDto.limit` đủ phủ trọn
 * 1 phiên (kể cả resume nhiều lần) → trả đủ transcript.
 */
import { GetProgressDto } from './chat-roleplay-livekit.dto';

describe('GetProgressDto — limit default (resume mất tin nhắn)', () => {
  it('limit default ĐỦ LỚN để FE-không-gửi-limit nhận trọn hội thoại', () => {
    const dto = new GetProgressDto();
    expect(dto.limit).toBeGreaterThan(100);
  });

  it('KHÔNG còn default 10 (gốc gây cắt mất lượt cũ)', () => {
    const dto = new GetProgressDto();
    expect(dto.limit).not.toBe(10);
  });

  it('giữ page default = 1', () => {
    const dto = new GetProgressDto();
    expect(dto.page).toBe(1);
  });
});
