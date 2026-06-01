import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';

/**
 * Cho phép request chỉ khi header `X-Internal-Key` khớp env `INTERNAL_AGENT_KEY`.
 * Agent Python set header này khi gọi.
 */
@Injectable()
export class InternalAgentGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const provided = req.header('x-internal-key') ?? req.header('X-Internal-Key');
    const expected = process.env.INTERNAL_AGENT_KEY;
    if (!expected) {
      throw new UnauthorizedException('Internal agent key not configured');
    }
    if (provided !== expected) {
      throw new UnauthorizedException('Invalid internal agent key');
    }
    return true;
  }
}
