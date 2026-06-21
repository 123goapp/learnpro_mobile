/**
 * 2026-06-21 (P3 — chặn rò token). AuthGuard admin-bypass hardening:
 *  - GUARD_ADMIN UNSET → KHÔNG còn bypass (trước: `undefined === undefined` = admin không cần header).
 *  - keyadmin đúng → bypass; sai → đi tiếp JWT.
 * + source-lock request-logger redact authorization/keyadmin/x-internal-key + body secrets.
 */
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { AuthGuard } from './auth.guard';

const reflector = { getAllAndOverride: () => false } as never;
function ctxWith(req: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('AuthGuard admin-bypass hardening (P3)', () => {
  const ORIG = process.env.GUARD_ADMIN;
  afterEach(() => {
    if (ORIG === undefined) delete process.env.GUARD_ADMIN;
    else process.env.GUARD_ADMIN = ORIG;
  });

  it('GUARD_ADMIN UNSET + KHÔNG header → KHÔNG bypass (FAIL trên code cũ undefined===undefined)', async () => {
    delete process.env.GUARD_ADMIN;
    const jwt = { verifyAsync: jest.fn().mockRejectedValue(new Error('no token')) } as never;
    const guard = new AuthGuard(reflector, jwt);
    // không admin-bypass → rơi xuống nhánh JWT → authHeader rỗng → INVALID_TOKEN
    await expect(guard.canActivate(ctxWith({ headers: {} }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('keyadmin ĐÚNG → bypass admin (role=admin)', async () => {
    process.env.GUARD_ADMIN = 'super-secret-admin-key-1234567890';
    const jwt = { verifyAsync: jest.fn() } as never;
    const guard = new AuthGuard(reflector, jwt);
    const req: Record<string, unknown> = {
      headers: { keyadmin: 'super-secret-admin-key-1234567890' },
    };
    expect(await guard.canActivate(ctxWith(req))).toBe(true);
    expect((req.user as { role: string }).role).toBe('admin');
  });

  it('keyadmin SAI → KHÔNG bypass (đi tiếp JWT → fail)', async () => {
    process.env.GUARD_ADMIN = 'super-secret-admin-key-1234567890';
    const jwt = { verifyAsync: jest.fn().mockRejectedValue(new Error('bad')) } as never;
    const guard = new AuthGuard(reflector, jwt);
    await expect(guard.canActivate(ctxWith({ headers: { keyadmin: 'wrong' } }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});

const LOG = fs.readFileSync(
  path.join(__dirname, '..', 'interceptors', 'request-logger.interceptor.ts'),
  'utf8',
);
describe('request-logger redaction (P3, source-lock)', () => {
  it('redact header authorization/keyadmin/x-internal-key + body secret', () => {
    expect(LOG).toContain("'authorization'");
    expect(LOG).toContain("'keyadmin'");
    expect(LOG).toContain("'x-internal-key'");
    expect(LOG).toContain("'refreshtoken'");
    expect(LOG).toContain('[REDACTED]');
    expect(LOG).toContain('redactHeaders(req?.headers)');
    expect(LOG).toContain('redactBody(req?.body)');
  });
});
