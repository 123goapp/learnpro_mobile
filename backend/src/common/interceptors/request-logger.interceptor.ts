import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

// P3 2026-06-21: REDACT thông tin nhạy cảm TRƯỚC khi log. request-logger ghi ra file (DailyRotateFile,
// giữ 14 ngày) + stdout → Loki/Grafana. TRƯỚC: log NGUYÊN `authorization: Bearer <JWT>` + `keyadmin`
// (admin master key) + `x-internal-key` + body (refreshToken/idToken/password) → ai đọc được log/Loki/
// volume `logs/` LẤY ĐƯỢC token đăng nhập của user bất kỳ (impersonate) + admin bypass + internal key.
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'keyadmin',
  'x-internal-key',
  'cookie',
  'set-cookie',
]);
const SENSITIVE_BODY_KEYS = new Set([
  'password',
  'passwordhash',
  'refreshtoken',
  'idtoken',
  'accesstoken',
  'token',
  'firebasetoken',
  'secret',
]);

function redactHeaders(headers: unknown): unknown {
  if (!headers || typeof headers !== 'object') return headers;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
    out[k] = SENSITIVE_HEADERS.has(k.toLowerCase()) ? '[REDACTED]' : v;
  }
  return out;
}

function redactBody(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    out[k] = SENSITIVE_BODY_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : v;
  }
  return out;
}

@Injectable()
export class RequestLoggerInterceptor implements NestInterceptor {
  private readonly logger = new WinstonLoggerService();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const startedAt = Date.now();
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const method = req?.method;
    const url = req?.originalUrl ?? req?.url;
    const handler = `${context.getClass().name}.${context.getHandler().name}`;
    const query = req?.query;
    const body = redactBody(req?.body);
    const headers = redactHeaders(req?.headers);

    const safeStringify = (value: unknown, maxLen = 5000) => {
      try {
        const str = JSON.stringify(value);
        if (str.length > maxLen) {
          return `${str.slice(0, maxLen)}...<truncated>`;
        }
        return str;
      } catch {
        return '<non-serializable>';
      }
    };

    return next.handle().pipe(
      tap(() => {
        const ms = Date.now() - startedAt;
        const statusCode = res?.statusCode;
        this.logger.log(
          `[HTTP] ${method} ${url} -> ${statusCode} (${ms}ms) | ${handler} | query=${safeStringify(
            query,
          )} body=${safeStringify(body)} headers=${safeStringify(headers)}`,
        );
      }),
      catchError((err) => {
        const ms = Date.now() - startedAt;
        const statusCode = res?.statusCode;
        this.logger.error(
          `[HTTP] ${method} ${url} -> ${statusCode ?? 'ERR'} (${ms}ms) | ${handler} | query=${safeStringify(
            query,
          )} body=${safeStringify(body)} headers=${safeStringify(headers)}`,
          err?.stack ?? String(err),
        );
        throw err;
      }),
    );
  }
}
