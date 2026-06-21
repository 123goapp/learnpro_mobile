import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * P2c (2026-06-21) — CHỈ cho `req.user.role === 'admin'` (set bởi AuthGuard khi header `keyadmin`
 * === `GUARD_ADMIN`). Dùng cho route quản trị/phá hoại: seed import (wipe giáo trình/character/speak),
 * list-all enumeration… Chạy SAU AuthGuard. KHÔNG phải admin → 403 FORBIDDEN_ADMIN_ONLY.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    if (request.user?.role === 'admin') {
      return true;
    }
    throw new ForbiddenException('FORBIDDEN_ADMIN_ONLY');
  }
}
