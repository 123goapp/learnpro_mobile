import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * Chặn IDOR / broken access control: user chỉ được thao tác (ghi/xoá) trên CHÍNH
 * tài khoản mình. Chạy SAU `AuthGuard` (đã gắn `req.user` từ JWT payload) → so khớp
 * `req.user.sub` với userId ở route param (`userId`/`id`, ưu tiên) → body → query.
 *
 * - GIỮ admin-bypass của AuthGuard: request mang header `keyadmin` hợp lệ →
 *   `req.user.role === 'admin'` → cho qua (ops tooling vẫn thao tác mọi user).
 * - Thiếu `sub` / thiếu param / KHÔNG khớp → 403 FORBIDDEN_NOT_OWNER.
 *
 * Dùng cho các route user-owned destructive/mutating: hard-delete, learning-progress,
 * remove, update, avatar, balance, time, isnew. KHÔNG đổi shape response (FE chỉ gửi
 * đúng userId của mình nên không bị ảnh hưởng).
 */
@Injectable()
export class SelfUserGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // Admin (keyadmin-header) — giữ nguyên hành vi bypass của AuthGuard.
    if (user?.role === 'admin') {
      return true;
    }

    const sub = user?.sub;
    // Thứ tự lấy id mục tiêu: route param (ƯU TIÊN — giữ nguyên hành vi cũ cho
    // UserController) → body.userId → query.userId. Nhờ vậy 1 guard dùng được cho CẢ
    // route param (:userId/:id) LẪN route nhận userId trong body/query (token-livekit,
    // /agent, các endpoint AI). FE luôn gửi đúng userId của chính mình → FE-impact=0;
    // chỉ chặn khi cố thao tác trên id người khác.
    // ⚠️ `params.id` được COI LÀ user id (đúng cho UserController). KHÔNG áp guard này lên
    // route có `:id` là id TÀI NGUYÊN khác (lesson/folder…) — ở đó chỉ dùng body/query userId.
    const targetId =
      request.params?.userId ??
      request.params?.id ??
      request.body?.userId ??
      request.query?.userId;

    if (!sub || !targetId || String(sub) !== String(targetId)) {
      throw new ForbiddenException('FORBIDDEN_NOT_OWNER');
    }

    return true;
  }
}
