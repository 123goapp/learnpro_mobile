import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Histogram, Counter } from 'prom-client';
import { Observable } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  private static requestDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status_class'],
    buckets: [0.05, 0.1, 0.2, 0.5, 1, 2, 5],
  });

  private static requestTotal = new Counter({
    name: 'http_requests_total',
    help: 'HTTP requests total',
    labelNames: ['method', 'route', 'status_class'],
  });

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const start = process.hrtime.bigint();

    const method = req?.method ?? 'UNKNOWN';
    const route = req?.route?.path || req?.path || req?.originalUrl || 'unknown';

    const record = (statusCode: number) => {
      const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
      const statusClass = `${Math.floor(statusCode / 100)}xx`;
      HttpMetricsInterceptor.requestDuration.observe(
        { method, route, status_class: statusClass },
        durationSec,
      );
      HttpMetricsInterceptor.requestTotal.inc({ method, route, status_class: statusClass });
    };

    return next.handle().pipe(
      tap(() => {
        record(res?.statusCode ?? 200);
      }),
      catchError((err) => {
        record(res?.statusCode ?? 500);
        throw err;
      }),
    );
  }
}
