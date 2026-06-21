import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

/**
 * P2 SHADOW (2026-06-21) — QUAN SÁT, KHÔNG chặn. Log mọi request mà userId client gửi
 * TƯỜNG MINH (`body.userId` / `query.userId` / param `:userId`) KHÁC `req.user.sub`
 * (và không phải admin) → lưới an toàn phát hiện luồng cross-user BẤT NGỜ của FE TRƯỚC
 * khi bật `SelfUserGuard` enforce diện rộng.
 *
 * Đã verify code FE (2026-06-21): mọi call API dùng `getUserId()` của chính mình, KHÔNG
 * có cross-user → KỲ VỌNG 0 dòng `[IDOR-SHADOW]`. Nếu xuất hiện → đó CHÍNH XÁC là luồng
 * cần xử trước khi enforce.
 *
 * CHỈ so field user TƯỜNG MINH — KHÔNG dùng `params.id` (vì `:id` có thể là id TÀI NGUYÊN
 * lesson/folder/… → tránh false-positive). Best-effort: lỗi nội bộ KHÔNG ảnh hưởng request.
 */
@Injectable()
export class OwnershipShadowInterceptor implements NestInterceptor {
  private readonly logger = new WinstonLoggerService();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    try {
      const req = context.switchToHttp().getRequest();
      const user = req?.user;
      if (user && user.role !== 'admin' && user.sub != null) {
        const sent = req.body?.userId ?? req.query?.userId ?? req.params?.userId;
        if (sent != null && String(sent) !== String(user.sub)) {
          const handler = `${context.getClass().name}.${context.getHandler().name}`;
          this.logger.log(
            `[IDOR-SHADOW] ${req.method} ${req.originalUrl ?? req.url} | ${handler} | sub=${user.sub} sent=${sent}`,
          );
        }
      }
    } catch {
      // best-effort — không bao giờ làm hỏng request
    }
    return next.handle();
  }
}
