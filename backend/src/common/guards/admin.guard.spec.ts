/**
 * 2026-06-21 (P2c). AdminGuard (route quản trị/seed) + assertSelfOrThrow (ownership cho route
 * MULTIPART, check trong handler) + source-lock wiring: 4 seed controller admin-only,
 * evaluation 3 route multipart có assertSelfOrThrow.
 */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { AdminGuard } from './admin.guard';
import { assertSelfOrThrow } from './self-user.util';

function ctx(user: unknown): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => ({ user }) }) } as unknown as ExecutionContext;
}

describe('AdminGuard', () => {
  const g = new AdminGuard();
  it('admin (keyadmin) → true', () => expect(g.canActivate(ctx({ role: 'admin' }))).toBe(true));
  it('user thường → 403', () => expect(() => g.canActivate(ctx({ sub: 'u1' }))).toThrow(ForbiddenException));
  it('không có user → 403', () => expect(() => g.canActivate(ctx(undefined))).toThrow(ForbiddenException));
});

describe('assertSelfOrThrow (ownership multipart)', () => {
  it('sub === userId → pass', () => expect(() => assertSelfOrThrow({ sub: 'u1' }, 'u1')).not.toThrow());
  it('admin → pass dù khác userId', () => expect(() => assertSelfOrThrow({ role: 'admin' }, 'u2')).not.toThrow());
  it('lệch → 403', () => expect(() => assertSelfOrThrow({ sub: 'u1' }, 'u2')).toThrow(ForbiddenException));
  it('thiếu userId → 403', () => expect(() => assertSelfOrThrow({ sub: 'u1' }, undefined)).toThrow(ForbiddenException));
  it('thiếu sub → 403', () => expect(() => assertSelfOrThrow(undefined, 'u1')).toThrow(ForbiddenException));
});

const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');
describe('P2c wiring (source-lock)', () => {
  it('4 seed controller: @UseGuards(AuthGuard, AdminGuard)', () => {
    const files = [
      ['lessons', 'controllers', 'seed-lessons.controller.ts'],
      ['character', 'controllers', 'seed-character.controller.ts'],
      ['speaks', 'controllers', 'seed-speak.controller.ts'],
      ['role-play-livekit', 'controllers', 'seed-roleplay-livekit.controller.ts'],
    ];
    for (const f of files) {
      expect(read('..', '..', 'modules', ...f)).toMatch(/@UseGuards\(AuthGuard,\s*AdminGuard\)/);
    }
  });
  it('evaluation: 3 handler multipart có assertSelfOrThrow', () => {
    const src = read('..', '..', 'modules', 'evaluation', 'controllers', 'evaluation.controller.ts');
    expect((src.match(/assertSelfOrThrow\(/g) || []).length).toBe(3);
  });
});
