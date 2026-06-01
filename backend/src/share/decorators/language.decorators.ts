import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const Language = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const request = ctx.switchToHttp().getRequest();
  const headerValue = request?.headers?.['x-native-language'];
  if (typeof headerValue === 'string' && headerValue.trim().length > 0) {
    return headerValue;
  }
  return 'en';
});
