/**
 * Feature (2026-06-18) — Giới hạn FREE 5'/NGÀY, chống hack đổi đồng-hồ/tz device.
 * Reset = mốc UTC tuyệt đối (freeDailyResetAt) gate bằng GIỜ SERVER. Tách hẳn
 * trial 20' (premium_trial_used_seconds).
 *
 * Math thuần đã test kỹ ở free-daily-limit.util.spec.ts. Đây là source-lock cho
 * phần TÍCH HỢP (DI-nặng → quét source theo convention user.service.*.spec).
 */
import * as fs from 'fs';
import * as path from 'path';

describe('Free-daily-limit integration (source-lock)', () => {
  const SVC = fs.readFileSync(path.join(__dirname, 'user.service.ts'), 'utf8');
  const CTRL = fs.readFileSync(
    path.join(__dirname, '..', '..', 'token-livekit', 'token-livekit.controller.ts'),
    'utf8',
  );
  const ENT = fs.readFileSync(
    path.join(__dirname, '..', 'entities', 'user.entity.ts'),
    'utf8',
  );

  it('updateTime chỉ tính khi effectively FREE (KHÔNG đụng trial active chưa tiêu)', () => {
    expect(SVC).toContain('premiumTrialActive === true && user.premiumTrialUsed !== true');
    expect(SVC).toContain('user.paymentStatus === PaymentStatus.FREE && !inActiveTrial');
    expect(SVC).toContain('computeFreeDailyLimit(');
    // 4 cột được ghi lại sau khi tính
    expect(SVC).toContain('user.freeDailyUsedSeconds = nextFree.usedSeconds');
    expect(SVC).toContain('user.freeDailyResetAt = nextFree.resetAt');
    expect(SVC).toContain('user.freeDailyLimited = nextFree.limited');
    expect(SVC).toContain('user.freeDailyLimitedAt = nextFree.limitedAt');
  });

  it('getFreeDailyLimitState lazy-reset lúc đọc theo GIỜ SERVER (chống device hack)', () => {
    const i = SVC.indexOf('async getFreeDailyLimitState(');
    expect(i).toBeGreaterThan(0);
    const body = SVC.slice(i, i + 1600);
    // PAID / trial active chưa tiêu → không áp
    expect(body).toContain('u.paymentStatus === PaymentStatus.PAID || inActiveTrial');
    // rollover ở read-time: now >= resetAt → coi như chưa limited
    expect(body).toContain('now.getTime() >= new Date(u.freeDailyResetAt).getTime()');
    expect(body).toContain('freeDailyRemainingSeconds(');
  });

  it('token-livekit trả freeDailyLimit ở CẢ 3 response (mirror premiumTrial) cho FE chặn', () => {
    const occurrences = CTRL.split('getFreeDailyLimitState(data.userId)').length - 1;
    expect(occurrences).toBe(3);
    expect(CTRL).toContain('token, conversationId, premiumTrial, freeDailyLimit');
    expect(CTRL).toContain('token, roomName, premiumTrial, freeDailyLimit');
    expect(CTRL).toContain('token, premiumTrial, freeDailyLimit');
  });

  it('Entity có 4 cột free-daily (additive, default/nullable)', () => {
    expect(ENT).toContain("name: 'free_daily_used_seconds'");
    expect(ENT).toContain("name: 'free_daily_reset_at'");
    expect(ENT).toContain("name: 'free_daily_limited'");
    expect(ENT).toContain("name: 'free_daily_limited_at'");
  });
});
