import { applyDecorators } from '@nestjs/common';
import { ApiHeader, ApiSecurity } from '@nestjs/swagger';

export const ApiSecured = () =>
  applyDecorators(
    ApiSecurity('guard'),
    ApiSecurity('key'),
    ApiSecurity('timestamps'),
    ApiHeader({
      name: 'guard',
      required: false,
      description: 'Set to admin to bypass key validation',
    }),
    ApiHeader({
      name: 'key',
      required: true,
      description: 'Signed access key',
    }),
    ApiHeader({
      name: 'timestamps',
      required: true,
      description: 'Signed timestamp',
    }),
  );
