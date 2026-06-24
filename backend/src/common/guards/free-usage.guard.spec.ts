/**
 * 2026-06-21 (P1 — chặn TRỘM usage AI). FreeUsageGuard biến server thành nguồn-sự-thật
 * cho hạn mức free-daily: trước đây hạn mức chỉ là cờ FE đọc (API vẫn phục vụ → sửa client
 * là dùng AI vô hạn). Guard 403 TRƯỚC khi mint token-livekit / gọi LLM khi limited=true.
 */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { FreeUsageGuard } from './free-usage.guard';

function ctx(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

function build(state: unknown, opts: { throws?: boolean } = {}) {
  const getFreeDailyLimitState = jest.fn().mockImplementation(() =>
    opts.throws ? Promise.reject(new Error('db down')) : Promise.resolve(state),
  );
  const userService = { getFreeDailyLimitState } as never;
  return { guard: new FreeUsageGuard(userService), getFreeDailyLimitState };
}

describe('FreeUsageGuard (chặn trộm usage AI server-side)', () => {
  const UID = 'fd0819fa-ecfb-41ab-9b33-8bc9f64692ca';

  it('CHẶN (403) khi limited=true (FREE đã hết hạn mức ngày)', async () => {
    const { guard } = build({ limited: true });
    await expect(guard.canActivate(ctx({ sub: UID }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cho qua khi limited=false (còn quota / PAID — trial KHÔNG miễn từ 2026-06-24)', async () => {
    const { guard } = build({ limited: false });
    expect(await guard.canActivate(ctx({ sub: UID }))).toBe(true);
  });

  it('admin (keyadmin-header) → bỏ qua, KHÔNG tra cứu quota', async () => {
    const { guard, getFreeDailyLimitState } = build({ limited: true });
    expect(await guard.canActivate(ctx({ role: 'admin' }))).toBe(true);
    expect(getFreeDailyLimitState).not.toHaveBeenCalled();
  });

  it('không có sub (AuthGuard đã gác) → cho qua, không tra cứu', async () => {
    const { guard, getFreeDailyLimitState } = build({ limited: true });
    expect(await guard.canActivate(ctx({}))).toBe(true);
    expect(getFreeDailyLimitState).not.toHaveBeenCalled();
  });

  it('FAIL-OPEN: lỗi tra cứu (DB blip) → KHÔNG chặn (tránh khoá nhầm user trả phí)', async () => {
    const { guard } = build(null, { throws: true });
    expect(await guard.canActivate(ctx({ sub: UID }))).toBe(true);
  });

  it('tra cứu đúng userId lấy từ req.user.sub', async () => {
    const { guard, getFreeDailyLimitState } = build({ limited: false });
    await guard.canActivate(ctx({ sub: UID }));
    expect(getFreeDailyLimitState).toHaveBeenCalledWith(UID);
  });
});
