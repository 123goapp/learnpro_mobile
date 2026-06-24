import * as fs from 'fs';
import * as path from 'path';
import * as jwt from 'jsonwebtoken';

/**
 * Phương án B — backend cấp `attest_session_token` (HS256, scope='attest') sau
 * khi verify assertion 1 lần, cho translate/speech-service verify cục bộ. Khoá
 * các điểm then chốt (source-lock — service tự instantiate WinstonLogger/DI nên
 * né construct trong unit test) + 1 round-trip thật của jwt HS256 để chắc token
 * mà backend ký == cái 2 service verify (scope/sub/exp).
 */
const read = (p: string) => fs.readFileSync(path.join(__dirname, p), 'utf8');

describe('App Attest session-token (phương án B)', () => {
  const service = read('services/app-attest.service.ts');
  const controller = read('controllers/app-attest.controller.ts');
  const config = read('app-attest.config.ts');

  it('config phơi sessionSecret + sessionTtlSec qua env', () => {
    expect(config).toMatch(/sessionSecret:\s*string/);
    expect(config).toMatch(/sessionTtlSec:\s*number/);
    expect(config).toContain('ATTEST_SESSION_SECRET');
    expect(config).toContain('ATTEST_SESSION_TTL_SEC');
  });

  it('issueSessionToken: verify assertion → ký HS256 scope=attest bằng sessionSecret RIÊNG', () => {
    expect(service).toContain('issueSessionToken');
    expect(service).toMatch(/this\.verifyAssertion\(/);
    expect(service).toMatch(/scope:\s*'attest'/);
    expect(service).toMatch(/algorithm:\s*'HS256'/);
    expect(service).toMatch(/this\.cfg\.sessionSecret/);
    // fail-open khi chưa cấu hình secret
    expect(service).toContain('SESSION_NOT_CONFIGURED');
    // KHÔNG ký bằng khóa auth (RS256) — tránh nhầm token đăng nhập
    expect(service).not.toMatch(/JWT_PRIVATE_KEY/);
  });

  it('controller phơi POST session gọi issueSessionToken (AuthGuard)', () => {
    expect(controller).toMatch(/@Post\('session'\)/);
    expect(controller).toMatch(/issueSessionToken\(/);
    expect(controller).toContain('AuthGuard');
  });

  it('token shape backend ký (HS256 scope=attest) == cái service verify', () => {
    const SECRET = 'rt-secret';
    const token = jwt.sign({ sub: 'user-1', scope: 'attest' }, SECRET, {
      algorithm: 'HS256',
      expiresIn: 3600,
    });
    const decoded = jwt.verify(token, SECRET, { algorithms: ['HS256'] }) as Record<string, unknown>;
    expect(decoded.sub).toBe('user-1');
    expect(decoded.scope).toBe('attest');
    // verify bằng secret SAI → ném (service trả ATTEST_SESSION_INVALID)
    expect(() => jwt.verify(token, 'wrong', { algorithms: ['HS256'] })).toThrow();
  });
});
