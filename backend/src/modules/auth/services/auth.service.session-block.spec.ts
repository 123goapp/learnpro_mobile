/**
 * 2026-06-23 — SINGLE-DEVICE (yêu cầu user): 1 thiết bị/lúc, máy đăng nhập TRƯỚC giữ session.
 * Login máy MỚI (deviceId khác) khi đã có session active → throw ACCOUNT_IN_USE (405) → FE hiện
 * SessionConflictPopup + CHẶN (KHÔNG force-login). (Revert auto-takeover 2026-06-23 sáng — sai hướng.)
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { AuthService } from './auth.service';

function buildService(session: unknown) {
  const redisService = {
    getCache: async (_key: string) => session ?? null,
    clearCache: async () => undefined,
    setCache: async () => undefined,
  };
  const service = new AuthService(
    {} as never, // jwtService
    redisService as never,
    {} as never, // firebaseService
    {} as never, // deviceRepository
    {} as never, // userRepository
    {} as never, // cacheService
    {} as never, // cacheInvalidation
    {} as never, // cacheLockService
    {} as never, // coinService
  );
  return service;
}

type Assert = (u: string, d: string) => Promise<void>;

describe('AuthService.assertSessionOwnerOrThrow — single-device block', () => {
  it('máy KHÁC đang active → throw ACCOUNT_IN_USE (chặn login máy mới)', async () => {
    const svc = buildService({ sessionId: 'S1', deviceId: 'A' });
    await expect(
      (svc as unknown as { assertSessionOwnerOrThrow: Assert }).assertSessionOwnerOrThrow('u1', 'B'),
    ).rejects.toThrow('ACCOUNT_IN_USE');
  });

  it('CÙNG máy re-login (deviceId khớp) → KHÔNG throw', async () => {
    const svc = buildService({ sessionId: 'S1', deviceId: 'A' });
    // await không reject = pass (custom jest types không có .resolves).
    await (svc as unknown as { assertSessionOwnerOrThrow: Assert }).assertSessionOwnerOrThrow('u1', 'A');
    expect(true).toBe(true);
  });

  it('chưa có session active (máy ĐẦU TIÊN) → KHÔNG throw', async () => {
    const svc = buildService(null);
    await (svc as unknown as { assertSessionOwnerOrThrow: Assert }).assertSessionOwnerOrThrow('u1', 'B');
    expect(true).toBe(true);
  });
});

describe('login single-device wiring (source-lock — chống tái phát auto-takeover)', () => {
  const src = readFileSync(join(__dirname, 'auth.service.ts'), 'utf8');

  it('loginDevice + loginSocial gọi assertSessionOwnerOrThrow (chặn), KHÔNG evictIfExists/takeover', () => {
    expect(src).toContain('this.assertSessionOwnerOrThrow(finalUserId, payload.deviceId)');
    expect(src).toContain('this.assertSessionOwnerOrThrow(savedUser.id, payload.deviceId)');
    expect(src).not.toContain('evictIfExists'); // gỡ HẲN auto-takeover
    expect(src).toContain('AUTH_ERROR.ACCOUNT_IN_USE');
  });

  it('assertSessionOwnerOrThrow chặn STRICT (KHÔNG skip theo isNew)', () => {
    // Không truyền isNew vào assert → chặn kể cả user mới (is_new=true).
    expect(src).not.toMatch(/assertSessionOwnerOrThrow\([^)]*isNew/);
  });
});
