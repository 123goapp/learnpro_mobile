import { ForbiddenException } from '@nestjs/common';

/**
 * P2c (2026-06-21) — assert caller sở hữu `targetUserId` (hoặc admin). Dùng TRONG handler cho route
 * MULTIPART (`@UseInterceptors(FileInterceptor)`) — nơi guard KHÔNG đọc được `req.body` (multer parse
 * body Ở INTERCEPTOR, chạy SAU guard) → phải check trong handler (sau khi multer đã parse). Admin
 * (keyadmin) miễn. Thiếu sub / thiếu userId / lệch → 403 FORBIDDEN_NOT_OWNER.
 */
export function assertSelfOrThrow(
  user: { sub?: string; role?: string } | undefined,
  targetUserId: string | undefined | null,
): void {
  if (user?.role === 'admin') return;
  if (!user?.sub || !targetUserId || String(user.sub) !== String(targetUserId)) {
    throw new ForbiddenException('FORBIDDEN_NOT_OWNER');
  }
}
