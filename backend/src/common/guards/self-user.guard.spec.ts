/**
 * Regression (2026-06-15) — [Security/IDOR] `DELETE /users/:id/hard-delete` (và các
 * route ghi/xoá user-owned khác) trước đây CHỈ có AuthGuard (xác thực) → BẤT KỲ user
 * đăng nhập nào cũng xoá/sửa được tài khoản người khác bằng cách đổi `:id` trên URL.
 *
 * Fix: `SelfUserGuard` so khớp `req.user.sub` với route param (`userId`/`id`), giữ
 * admin-bypass (`req.user.role==='admin'`) của AuthGuard; áp cho 8 route ghi/xoá.
 */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { SelfUserGuard } from './self-user.guard';

function ctx(user: unknown, params: Record<string, string>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user, params }) }),
  } as unknown as ExecutionContext;
}

describe('SelfUserGuard (IDOR ownership)', () => {
  const guard = new SelfUserGuard();
  const UID = 'fd0819fa-ecfb-41ab-9b33-8bc9f64692ca';
  const OTHER = 'a24f031f-2b34-4430-9336-77ca0a3f6520';

  it('cho qua khi sub === param id (owner)', () => {
    expect(guard.canActivate(ctx({ sub: UID }, { id: UID }))).toBe(true);
  });

  it('cho qua khi sub === param userId (route isnew)', () => {
    expect(guard.canActivate(ctx({ sub: UID }, { userId: UID }))).toBe(true);
  });

  it('cho qua admin (keyadmin-header) bất kể param', () => {
    expect(guard.canActivate(ctx({ role: 'admin' }, { id: OTHER }))).toBe(true);
  });

  it('CHẶN khi sub !== param id (xoá tài khoản người khác) → Forbidden', () => {
    expect(() => guard.canActivate(ctx({ sub: UID }, { id: OTHER }))).toThrow(ForbiddenException);
  });

  it('CHẶN khi thiếu sub → Forbidden', () => {
    expect(() => guard.canActivate(ctx({}, { id: UID }))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx(undefined, { id: UID }))).toThrow(ForbiddenException);
  });

  it('CHẶN khi thiếu param target → Forbidden', () => {
    expect(() => guard.canActivate(ctx({ sub: UID }, {}))).toThrow(ForbiddenException);
  });

  it('userId được ưu tiên hơn id khi cả hai có mặt', () => {
    // route isnew chỉ có :userId; nếu lệch userId thì chặn dù id (vắng) — đảm bảo ưu tiên userId
    expect(() => guard.canActivate(ctx({ sub: UID }, { userId: OTHER }))).toThrow(ForbiddenException);
  });
});

describe('SelfUserGuard — userId ở body/query (token-livekit, endpoint AI) [2026-06-21]', () => {
  const guard = new SelfUserGuard();
  const UID = 'fd0819fa-ecfb-41ab-9b33-8bc9f64692ca';
  const OTHER = 'a24f031f-2b34-4430-9336-77ca0a3f6520';
  const ctxBQ = (user: unknown, body?: unknown, query?: unknown): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user, params: {}, body, query }) }),
    }) as unknown as ExecutionContext;

  it('cho qua khi sub === body.userId (FE gửi đúng userId của mình)', () => {
    expect(guard.canActivate(ctxBQ({ sub: UID }, { userId: UID }))).toBe(true);
  });

  it('CHẶN khi sub !== body.userId (mint token / thao tác HỘ người khác) → Forbidden', () => {
    expect(() => guard.canActivate(ctxBQ({ sub: UID }, { userId: OTHER }))).toThrow(ForbiddenException);
  });

  it('cho qua khi sub === query.userId', () => {
    expect(guard.canActivate(ctxBQ({ sub: UID }, undefined, { userId: UID }))).toBe(true);
  });

  it('CHẶN khi sub !== query.userId → Forbidden', () => {
    expect(() => guard.canActivate(ctxBQ({ sub: UID }, undefined, { userId: OTHER }))).toThrow(
      ForbiddenException,
    );
  });

  it('admin (keyadmin) bypass dù body.userId lệch', () => {
    expect(guard.canActivate(ctxBQ({ role: 'admin' }, { userId: OTHER }))).toBe(true);
  });
});

describe('SelfUserGuard wiring trên UserController (source-lock)', () => {
  const CTRL = fs.readFileSync(
    path.join(__dirname, '..', '..', 'modules', 'user', 'controllers', 'user.controller.ts'),
    'utf8',
  );

  it('import SelfUserGuard', () => {
    expect(CTRL).toContain("import { SelfUserGuard } from '../../../common/guards/self-user.guard'");
  });

  it('áp @UseGuards(SelfUserGuard) cho 3 route DESTRUCTIVE delete', () => {
    for (const route of [
      "@Delete(':id/hard-delete')",
      "@Delete(':id/learning-progress')",
      "@Delete(':id')",
    ]) {
      const re = new RegExp(
        route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\n\\s*@UseGuards\\(SelfUserGuard\\)',
      );
      expect(CTRL).toMatch(re);
    }
  });

  it('áp đủ cho mọi route ghi/xoá user-owned (8 lần)', () => {
    const count = (CTRL.match(/@UseGuards\(SelfUserGuard\)/g) || []).length;
    expect(count).toBe(8);
  });
});
