/**
 * 2026-06-21 (P1 — chặn trộm usage AI) source-lock: token-livekit là vector trộm usage
 * lớn nhất (mint token + dispatch agent voice = ~90% chi phí AI). Khoá: controller PHẢI
 * gắn SelfUserGuard (chặn IDOR mint hộ user khác) + FreeUsageGuard (gác hạn mức server-side
 * TRƯỚC khi mint) cùng AuthGuard, ở class-level (mọi route đều tiêu quota).
 */
import * as fs from 'fs';
import * as path from 'path';

const CTRL = fs.readFileSync(path.join(__dirname, 'token-livekit.controller.ts'), 'utf8');

describe('token-livekit security wiring (P1)', () => {
  it('import đủ 3 guard', () => {
    expect(CTRL).toContain("from 'src/common/guards/auth.guard'");
    expect(CTRL).toContain("from 'src/common/guards/self-user.guard'");
    expect(CTRL).toContain("from 'src/common/guards/free-usage.guard'");
  });

  it('áp @UseGuards(AuthGuard, SelfUserGuard, FreeUsageGuard) ở class-level', () => {
    expect(CTRL).toMatch(/@UseGuards\(AuthGuard,\s*SelfUserGuard,\s*FreeUsageGuard\)/);
  });

  it('KHÔNG còn @UseGuards(AuthGuard) trơ (thiếu 2 guard kia)', () => {
    expect(CTRL).not.toMatch(/@UseGuards\(AuthGuard\)\s*$/m);
  });
});
