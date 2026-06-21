import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { UserService } from '@modules/user/services/user.service';

/**
 * Chặn TRỘM usage AI ở TẦNG SERVER. Trước đây hạn mức free-daily chỉ là một CỜ mà
 * `getFreeDailyLimitState` trả về để FE đọc và tự popup/chặn — còn API thì vẫn phục
 * vụ. FE bị khoá nhưng API mở ⇒ chỉ cần sửa client (hoặc gọi thẳng API) là dùng AI
 * vô hạn. Guard này biến SERVER thành nguồn-sự-thật: khi user FREE đã hết hạn mức
 * ngày → 403 TRƯỚC khi mint token-livekit / gọi LLM.
 *
 * - Chạy SAU `AuthGuard` (cần `req.user`). Admin (keyadmin-header) → bỏ qua (ops tooling).
 * - PAID / trial Premium đang active KHÔNG bị chặn: `getFreeDailyLimitState` đã tự trả
 *   `limited=false` cho 2 nhóm này (xem user.service), nên guard chỉ cần đọc cờ `limited`.
 * - BEST-EFFORT (fail-open khi LỖI): tra cứu lỗi (DB blip) → KHÔNG chặn, tránh khoá nhầm
 *   user đang trả phí vì sự cố hạ tầng. Chỉ chặn khi CHẮC CHẮN `limited === true`.
 * - FE-impact=0: FE vốn đã tự chặn khi `limited` (đọc field trong response token-livekit)
 *   nên user THẬT không bao giờ chạm 403 này; chỉ client-sửa / bot mới bị chặn.
 *
 * Yêu cầu: module dùng guard phải có `UserService` khả dụng (import UserModule).
 */
@Injectable()
export class FreeUsageGuard implements CanActivate {
  constructor(private readonly userService: UserService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // Admin (keyadmin-header) — giữ nguyên bypass của AuthGuard.
    if (user?.role === 'admin') {
      return true;
    }

    const userId = user?.sub;
    // Không có sub (AuthGuard đã gác trước đó) → không có gì để kiểm, cho qua.
    if (!userId) {
      return true;
    }

    const state = await this.userService
      .getFreeDailyLimitState(String(userId))
      .catch(() => null);

    if (state?.limited === true) {
      throw new ForbiddenException('FREE_DAILY_LIMIT_REACHED');
    }

    return true;
  }
}
