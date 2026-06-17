import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * Chặn IDOR / broken access control: user chỉ được thao tác (ghi/xoá) trên CHÍNH
 * tài khoản mình. Chạy SAU `AuthGuard` (đã gắn `req.user` từ JWT payload) → so khớp
 * `req.user.sub` với route param `userId` (ưu tiên) hoặc `id`.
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
    const targetId = request.params?.userId ?? request.params?.id;

    if (!sub || !targetId || String(sub) !== String(targetId)) {
      throw new ForbiddenException('FORBIDDEN_NOT_OWNER');
    }

    return true;
  }
}
