import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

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
    const body = req?.body;
    const headers = req?.headers;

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
