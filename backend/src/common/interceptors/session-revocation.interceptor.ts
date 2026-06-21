import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  UnauthorizedException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { RedisService } from '../../redis/redis.service';

/**
 * Mục 4b (2026-06-21) — REVOKE access token qua session Redis. `auth.guard` chỉ verify CHỮ KÝ JWT
 * (stateless) → logout / đổi-máy / session-conflict KHÔNG vô hiệu được access token tới khi hết hạn (1h).
 *
 * Interceptor (chạy SAU guard → `req.user` đã có): so `sessionId` trong token với session ACTIVE
 * (`session:${sub}` trong Redis — set lúc login, TTL 30 ngày, RENEW mỗi lần refresh). Lệch = đã có
 * login mới thay session / logout đã clear → token cũ NÊN bị revoke.
 *
 * - SHADOW mặc định: chỉ log `[SESSION-SHADOW]` (KHÔNG chặn). Bật enforce: env `SESSION_REVOKE_ENFORCE=true`
 *   → ném 401 `SESSION_REVOKED`. (Roll-out giống IDOR-shadow: quan sát DEV 0 mismatch lạ → mới enforce.)
 * - FAIL-OPEN: Redis lỗi HOẶC session null (hết 30d / evict) → KHÔNG chặn (ưu tiên availability, tránh
 *   logout nhầm hàng loạt khi Redis blip).
 * - admin (keyadmin, không có sub/sessionId) + route public (req.user undefined) → bỏ qua.
 */
@Injectable()
export class SessionRevocationInterceptor implements NestInterceptor {
  private readonly logger = new WinstonLoggerService();
  private readonly enforce = process.env.SESSION_REVOKE_ENFORCE === 'true';

  constructor(private readonly redisService: RedisService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      const req = context.switchToHttp().getRequest();
      const user = req?.user;
      if (user && user.role !== 'admin' && user.sub && user.sessionId) {
        const active = await this.redisService.getCache<{ sessionId?: string }>(
          `session:${user.sub}`,
        );
        if (active && active.sessionId && active.sessionId !== user.sessionId) {
          if (this.enforce) {
            throw new UnauthorizedException('SESSION_REVOKED');
          }
          this.logger.log(
            `[SESSION-SHADOW] would-revoke sub=${user.sub} token-session=${user.sessionId} active=${active.sessionId} ${req.method} ${req.originalUrl ?? req.url}`,
          );
        }
      }
    } catch (e) {
      if (e instanceof UnauthorizedException) throw e; // đường enforce
      // Redis lỗi / lỗi khác → FAIL-OPEN (không chặn)
    }
    return next.handle();
  }
}
