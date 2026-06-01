import { Injectable, PipeTransform, ArgumentMetadata } from '@nestjs/common';

@Injectable()
export class TrimPipe implements PipeTransform {
  private isObj(obj: unknown): obj is Record<string, unknown> {
    return typeof obj === 'object' && obj !== null;
  }

  private trim(values: Record<string, unknown>): Record<string, unknown> {
    Object.keys(values).forEach((key) => {
      if (key !== 'password') {
        const current = values[key];
        if (this.isObj(current)) {
          values[key] = this.trim(current);
        } else {
          if (typeof current === 'string') {
            values[key] = current.trim();
          }
        }
      }
    });
    return values;
  }

  transform(values: unknown, _metadata: ArgumentMetadata) {
    if (this.isObj(values)) {
      return this.trim(values);
    }
    return values;
  }
}
