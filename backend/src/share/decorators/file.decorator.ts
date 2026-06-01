import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { Express } from 'express';

export const ApiFile =
  (options?: { isArray?: boolean }): PropertyDecorator =>
  (target, propertyKey: string | symbol) => {
    if (options?.isArray) {
      ApiProperty({
        type: 'array',
        items: {
          type: 'string',
          format: 'binary',
        },
      })(target, propertyKey);
    } else {
      ApiProperty({
        type: 'string',
        format: 'binary',
      })(target, propertyKey);
    }
  };
@Injectable()
export class FileToBodyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      files?: Record<string, Express.Multer.File[]>;
      body: Record<string, unknown>;
    }>();
    const files = request.files ?? {};

    // Map files to body properties
    request.body.input = files.input?.[0];
    request.body.output = files.output?.[0];

    return next.handle();
  }
}

@Injectable()
export class FilesToBodyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const ctx = context.switchToHttp();
    const req = ctx.getRequest<{
      body?: Record<string, unknown>;
      files?: Express.Multer.File[];
    }>();
    if (req.body && Array.isArray(req.files) && req.files.length) {
      req.files.forEach((file: Express.Multer.File) => {
        const { fieldname } = file;
        const bodyValue = req.body[fieldname];
        if (!bodyValue) {
          req.body[fieldname] = [file];
        } else {
          (bodyValue as Express.Multer.File[]).push(file);
        }
      });
    }

    return next.handle();
  }
}

// @Injectable()
// export class FileToBodyInterceptor implements NestInterceptor {
//   intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
//     const ctx = context.switchToHttp();
//     const req = ctx.getRequest();
//     if (req.body && req.file?.fieldname) {
//       const { fieldname } = req.file;
//       if (!req.body[fieldname]) {
//         req.body[fieldname] = req.file;
//       }
//     }

//     return next.handle();
//   }
// }
