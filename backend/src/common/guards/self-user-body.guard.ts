import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * P2 (2026-06-21) — biến thể của SelfUserGuard CHỈ so userId ở `body.userId` / `query.userId`,
 * BỎ QUA `params`. Dùng cho route có `:id` / `:lessonId` / `:conversationId`… là id TÀI NGUYÊN
 * (KHÔNG phải userId) — nơi `SelfUserGuard` (vốn ưu tiên `params.id`) sẽ so NHẦM id tài nguyên với
 * `sub` → 403 oan.
 *
 * - Chạy SAU AuthGuard. Admin (keyadmin) → bỏ qua.
 * - Thiếu sub / thiếu body|query userId / lệch → 403 FORBIDDEN_NOT_OWNER.
 * - FE-impact=0: FE luôn gửi `getUserId()` của chính mình (đã verify) → khớp sub.
 */
@Injectable()
export class SelfUserBodyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (user?.role === 'admin') {
      return true;
    }

    const sub = user?.sub;
    const targetId = request.body?.userId ?? request.query?.userId;

    if (!sub || !targetId || String(sub) !== String(targetId)) {
      throw new ForbiddenException('FORBIDDEN_NOT_OWNER');
    }

    return true;
  }
}
