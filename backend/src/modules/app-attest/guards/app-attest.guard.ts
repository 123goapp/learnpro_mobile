import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { isAppAttestConfigured } from '../app-attest.config';
import { AppAttestService } from '../services/app-attest.service';

/**
 * 2026-06-23 — App Attest guard GLOBAL (APP_GUARD). Chạy TRƯỚC AuthGuard (controller-level) nên đọc
 * `sub` từ JWT trong header Authorization (KHÔNG verify chữ ký — chỉ để tra khóa; bảo mật thật nằm ở
 * chữ ký assertion + khóa Secure Enclave mà attacker không có).
 *
 * MONITOR (mặc định): log `[APP-ATTEST-SHADOW]`, KHÔNG chặn. ENFORCE (env APP_ATTEST_ENFORCE=true):
 * 401 nếu thiếu/sai assertion. Chưa cấu hình Team/Bundle ID → fail-open (coi như chưa bật).
 */
@Injectable()
export class AppAttestGuard implements CanActivate {
  private readonly logger = new WinstonLoggerService();

  constructor(private readonly service: AppAttestService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const cfg = this.service.getConfig();
    if (!isAppAttestConfigured(cfg)) return true; // chưa cấu hình → chưa bật

    const req = ctx.switchToHttp().getRequest();
    const path: string = req.originalUrl || req.url || '';
    if (!cfg.protectedPathPrefixes.some((p) => path.startsWith(p))) return true; // route không bảo vệ

    const userId = this.subFromAuth(req.headers?.authorization);
    const keyId = req.headers?.['x-app-attest-key-id'];
    const assertion = req.headers?.['x-app-attest-assertion'];
    const challenge = req.headers?.['x-app-attest-challenge'];

    if (!userId || !keyId || !assertion || !challenge) {
      this.logger.warn(
        `[APP-ATTEST-SHADOW] missing-assertion path=${path} user=${userId ?? '-'}`,
      );
      if (cfg.enforce) throw new UnauthorizedException('APP_ATTEST_REQUIRED');
      return true;
    }

    const res = await this.service.verifyAssertion(
      userId,
      String(keyId),
      String(assertion),
      String(challenge),
    );
    if (!res.valid) {
      this.logger.warn(
        `[APP-ATTEST-SHADOW] invalid path=${path} user=${userId} reason=${res.reason}`,
      );
      if (cfg.enforce) throw new UnauthorizedException(`APP_ATTEST_INVALID: ${res.reason}`);
    }
    return true;
  }

  private subFromAuth(authHeader: unknown): string | null {
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) return null;
    try {
      const payloadB64 = authHeader.slice(7).split('.')[1];
      const payload = JSON.parse(Buffer.from(payloadB64, 'base64').toString('utf8'));
      return typeof payload?.sub === 'string' ? payload.sub : null;
    } catch {
      return null;
    }
  }
}
