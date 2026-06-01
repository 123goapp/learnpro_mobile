import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class ResponseTransformInterceptor<T>
  implements NestInterceptor<T, { success: boolean; data: unknown; timestamp: string }>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<{ success: boolean; data: unknown; timestamp: string }> {
    return next.handle().pipe(
      map((data) => {
        const payload =
          data && typeof data === 'object' && 'data' in data
            ? (data as Record<string, unknown>).data
            : data;

        return {
          success: true,
          data: payload,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
