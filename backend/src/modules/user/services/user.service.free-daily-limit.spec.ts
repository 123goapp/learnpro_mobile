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

  it('updateTime cộng free_daily cho MỌI user FREE — ĐỘC LẬP trial (2026-06-24: bỏ bypass trial)', () => {
    // Bỏ "&& !inActiveTrial": trial chỉ mở quyền tutor, KHÔNG miễn quota AI/ngày.
    expect(SVC).toContain('const isEffectivelyFree = user.paymentStatus === PaymentStatus.FREE;');
    expect(SVC).not.toContain('PaymentStatus.FREE && !inActiveTrial');
    expect(SVC).toContain('computeFreeDailyLimit(');
    // 4 cột được ghi lại sau khi tính
    expect(SVC).toContain('user.freeDailyUsedSeconds = nextFree.usedSeconds');
    expect(SVC).toContain('user.freeDailyResetAt = nextFree.resetAt');
    expect(SVC).toContain('user.freeDailyLimited = nextFree.limited');
    expect(SVC).toContain('user.freeDailyLimitedAt = nextFree.limitedAt');
  });

  it('premium-trial counter VẪN chạy song song (trial 10\' tutor không bị gỡ)', () => {
    // updateTime cộng premiumTrialUsedSeconds độc lập với free_daily (2 counter).
    expect(SVC).toContain('user.premiumTrialActive === true');
    expect(SVC).toContain('user.premiumTrialUsed !== true');
    expect(SVC).toContain('premiumTrialUsedSeconds');
  });

  it('getFreeDailyLimitState: CHỈ PAID miễn free-daily (2026-06-24: trial KHÔNG còn bypass)', () => {
    const i = SVC.indexOf('async getFreeDailyLimitState(');
    expect(i).toBeGreaterThan(0);
    const body = SVC.slice(i, i + 2200);
    // CHỈ PAID → notLimited; trial KHÔNG còn được miễn (free-daily áp cả khi đang trial)
    expect(body).toContain('u.paymentStatus === PaymentStatus.PAID) return notLimited');
    expect(body).not.toContain('|| inActiveTrial');
    // rollover ở read-time: now >= resetAt → coi như chưa limited
    expect(body).toContain('now.getTime() >= new Date(u.freeDailyResetAt).getTime()');
    expect(body).toContain('freeDailyRemainingSeconds(');
  });

  it('token-livekit trả freeDailyLimit ở TẤT CẢ 5 endpoint AI (2026-06-20: thêm RolePlay + LiveTranslate)', () => {
    // 4 endpoint dùng data.userId (Freetalk/LearnPath/Demo/RolePlay); LiveTranslate
    // dùng user.id.toString() → tổng getFreeDailyLimitState( = 5.
    const byUserId = CTRL.split('getFreeDailyLimitState(data.userId)').length - 1;
    expect(byUserId).toBe(4); // + RolePlay (trước 3)
    const total = CTRL.split('getFreeDailyLimitState(').length - 1;
    expect(total).toBe(5); // phủ HẾT 5 luồng AI
    expect(CTRL).toContain('token, conversationId, premiumTrial, freeDailyLimit'); // Freetalk + Translate
    expect(CTRL).toContain('token, roomName, premiumTrial, freeDailyLimit'); // LearnPath
    expect(CTRL).toContain('token, premiumTrial, freeDailyLimit'); // Demo + RolePlay
  });

  it('updateTime build freeDailyLimit qua getFreeDailyLimitState (nhất quán override PAID/trial/lazy-reset)', () => {
    expect(SVC).toContain('const freeDailyLimit = await this.getFreeDailyLimitState(id);');
    // KHÔNG còn build thô từ `data` (trước: PAID/trial sau upgrade thấy limited=true cũ)
    expect(SVC).not.toContain('limited: Boolean(data?.freeDailyLimited)');
  });

  it('profile API trả freeDailyLimit để FE check BẤT CỨ LÚC NÀO (popup ngay, không cần token)', () => {
    const PROF = fs.readFileSync(
      path.join(__dirname, '..', '..', 'profile', 'services', 'profile.service.ts'),
      'utf8',
    );
    expect(PROF).toContain('getFreeDailyLimitState(userId)');
    expect(PROF).toContain('freeDailyLimit,');
  });

  it('Entity có 4 cột free-daily (additive, default/nullable)', () => {
    expect(ENT).toContain("name: 'free_daily_used_seconds'");
    expect(ENT).toContain("name: 'free_daily_reset_at'");
    expect(ENT).toContain("name: 'free_daily_limited'");
    expect(ENT).toContain("name: 'free_daily_limited_at'");
  });
});
