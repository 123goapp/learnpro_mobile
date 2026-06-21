/**
 * 2026-06-21 (Mục 4b + P4). SessionRevocationInterceptor: revoke access token qua session Redis,
 * SHADOW mặc định + FAIL-OPEN. + source-lock P4 (DTO MaxLength / json 1mb / file-size limit /
 * đăng ký APP_INTERCEPTOR).
 */
import { CallHandler, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import * as fs from 'fs';
import * as path from 'path';
import { SessionRevocationInterceptor } from './session-revocation.interceptor';

function ctx(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user, method: 'GET', originalUrl: '/x' }) }),
  } as unknown as ExecutionContext;
}
const next: CallHandler = { handle: () => of('ok') };
function redis(active: unknown, throws = false) {
  return {
    getCache: jest
      .fn()
      .mockImplementation(() =>
        throws ? Promise.reject(new Error('redis down')) : Promise.resolve(active),
      ),
  } as never;
}

describe('SessionRevocationInterceptor (mục 4b — revoke qua session Redis)', () => {
  const ORIG = process.env.SESSION_REVOKE_ENFORCE;
  afterEach(() => {
    if (ORIG === undefined) delete process.env.SESSION_REVOKE_ENFORCE;
    else process.env.SESSION_REVOKE_ENFORCE = ORIG;
  });

  it('session KHỚP → pass-through', async () => {
    delete process.env.SESSION_REVOKE_ENFORCE;
    const i = new SessionRevocationInterceptor(redis({ sessionId: 's1' }));
    const obs = await i.intercept(ctx({ sub: 'u1', sessionId: 's1' }), next);
    expect(await firstValueFrom(obs)).toBe('ok');
  });

  it('session LỆCH + shadow (mặc định) → vẫn pass (chỉ log)', async () => {
    delete process.env.SESSION_REVOKE_ENFORCE;
    const i = new SessionRevocationInterceptor(redis({ sessionId: 's-new' }));
    const obs = await i.intercept(ctx({ sub: 'u1', sessionId: 's-old' }), next);
    expect(await firstValueFrom(obs)).toBe('ok');
  });

  it('session LỆCH + enforce → ném 401 SESSION_REVOKED', async () => {
    process.env.SESSION_REVOKE_ENFORCE = 'true';
    const i = new SessionRevocationInterceptor(redis({ sessionId: 's-new' }));
    await expect(i.intercept(ctx({ sub: 'u1', sessionId: 's-old' }), next)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('admin (keyadmin) → bỏ qua check (enforce=true + redis lệch nhưng vẫn pass = chứng minh skip)', async () => {
    process.env.SESSION_REVOKE_ENFORCE = 'true';
    const i = new SessionRevocationInterceptor(redis({ sessionId: 's-new' }));
    const obs = await i.intercept(ctx({ role: 'admin' }), next);
    expect(await firstValueFrom(obs)).toBe('ok');
  });

  it('Redis lỗi → FAIL-OPEN (pass dù enforce)', async () => {
    process.env.SESSION_REVOKE_ENFORCE = 'true';
    const i = new SessionRevocationInterceptor(redis(null, true));
    const obs = await i.intercept(ctx({ sub: 'u1', sessionId: 's-old' }), next);
    expect(await firstValueFrom(obs)).toBe('ok');
  });

  it('session null (hết 30d / evict) → FAIL-OPEN (pass)', async () => {
    process.env.SESSION_REVOKE_ENFORCE = 'true';
    const i = new SessionRevocationInterceptor(redis(null));
    const obs = await i.intercept(ctx({ sub: 'u1', sessionId: 's-old' }), next);
    expect(await firstValueFrom(obs)).toBe('ok');
  });
});

const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');
describe('P4 source-lock', () => {
  it('app.module đăng ký SessionRevocationInterceptor qua APP_INTERCEPTOR', () => {
    const src = read('..', '..', 'app.module.ts');
    expect(src).toContain('SessionRevocationInterceptor');
    expect(src).toContain('APP_INTERCEPTOR');
  });
  it('chat-roleplay DTO: aiResponse/userResponse có @MaxLength (≥5)', () => {
    const src = read('..', '..', 'modules', 'chat-roleplay-livekit', 'dto', 'chat-roleplay-livekit.dto.ts');
    expect((src.match(/@MaxLength\(/g) || []).length).toBeGreaterThan(4);
  });
  it('main.ts json 1mb (KHÔNG còn 10mb)', () => {
    const src = read('..', '..', 'main.ts');
    expect(src).toContain("express.json({ limit: '1mb' })");
    expect(src).not.toContain("'10mb'");
  });
  it('evaluation + azure FileInterceptor có fileSize limit', () => {
    expect(read('..', '..', 'modules', 'evaluation', 'controllers', 'evaluation.controller.ts')).toContain('fileSize');
    expect(read('..', '..', 'modules', 'azure-pronunciation', 'controllers', 'azure-pronunciation.controller.ts')).toContain('fileSize');
  });
});
