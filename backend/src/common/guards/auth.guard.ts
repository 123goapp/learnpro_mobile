import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { timingSafeEqual } from 'crypto';

// P3 2026-06-21: so khớp chuỗi TIMING-SAFE (tránh dò admin master key qua side-channel của `===`).
function timingSafeStrEq(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    // P3 2026-06-21: CHỈ bypass admin khi GUARD_ADMIN được cấu hình (non-empty) + header keyadmin CÓ
    // giá trị + khớp TIMING-SAFE. Trước đây `adminKey === process.env.GUARD_ADMIN`: nếu GUARD_ADMIN
    // rỗng/unset → `undefined === undefined` = bypass admin KHÔNG cần header (lỗ "thiếu env = tắt auth").
    const expectedAdmin = process.env.GUARD_ADMIN;
    const adminKey = request.headers?.keyadmin ?? request.headers?.keyAdmin;
    if (
      expectedAdmin &&
      typeof adminKey === 'string' &&
      adminKey.length > 0 &&
      timingSafeStrEq(adminKey, expectedAdmin)
    ) {
      request.user = {
        role: 'admin',
        authBypass: 'keyadmin-header',
      };
      return true;
    }

    const authHeader = request.headers?.authorization ?? '';
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('INVALID_TOKEN');
    }

    const token = authHeader.replace('Bearer ', '').trim();
    try {
      const payload = await this.jwtService.verifyAsync(token);
      request.user = payload;
      return true;
    } catch (error: unknown) {
      if (error instanceof Error && (error as { name?: string }).name === 'TokenExpiredError') {
        throw new UnauthorizedException('TOKEN_EXPIRED');
      }
      throw new UnauthorizedException('INVALID_TOKEN');
    }
  }
}
