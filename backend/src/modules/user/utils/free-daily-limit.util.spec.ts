import {
  computeFreeDailyLimit,
  freeDailyRemainingSeconds,
  nextLocalMidnightUtc,
} from './free-daily-limit.util';

const D = (s: string) => new Date(s);
const BKK = 'Asia/Bangkok'; // UTC+7
const LIMIT = 300; // 5'

describe('nextLocalMidnightUtc', () => {
  it('returns next local midnight (UTC+7) as an absolute UTC instant', () => {
    // 2026-06-18 17:00 local (+7) → nửa đêm kế tiếp = 2026-06-19 00:00 +07
    //   = 2026-06-18T17:00:00Z
    expect(nextLocalMidnightUtc(D('2026-06-18T10:00:00Z'), BKK).toISOString()).toBe(
      '2026-06-18T17:00:00.000Z',
    );
  });

  it('falls back to default tz when none provided (no crash)', () => {
    expect(nextLocalMidnightUtc(D('2026-06-18T10:00:00Z'), null)).toBeInstanceOf(Date);
  });
});

describe('computeFreeDailyLimit', () => {
  const base = {
    timeZone: BKK,
    limitSeconds: LIMIT,
    usedSeconds: 0,
    resetAt: null as Date | null,
    limited: false,
    limitedAt: null as Date | null,
  };

  it('first use of the day: sets absolute resetAt + accumulates delta', () => {
    const out = computeFreeDailyLimit({
      ...base,
      now: D('2026-06-18T10:00:00Z'),
      deltaSeconds: 60,
    });
    expect(out.usedSeconds).toBe(60);
    expect(out.limited).toBe(false);
    expect(out.resetAt?.toISOString()).toBe('2026-06-18T17:00:00.000Z');
  });

  it('accumulates within the same day (now < resetAt → no reset)', () => {
    const out = computeFreeDailyLimit({
      ...base,
      now: D('2026-06-18T11:00:00Z'),
      deltaSeconds: 120,
      usedSeconds: 60,
      resetAt: D('2026-06-18T17:00:00Z'),
    });
    expect(out.usedSeconds).toBe(180);
    expect(out.limited).toBe(false);
    expect(out.resetAt?.toISOString()).toBe('2026-06-18T17:00:00.000Z'); // giữ nguyên
  });

  it('flips limited=true + records limitedAt (server now) when crossing 300s', () => {
    const now = D('2026-06-18T11:30:00Z');
    const out = computeFreeDailyLimit({
      ...base,
      now,
      deltaSeconds: 200,
      usedSeconds: 180, // 180+200=380 >= 300
      resetAt: D('2026-06-18T17:00:00Z'),
    });
    expect(out.usedSeconds).toBe(380);
    expect(out.limited).toBe(true);
    expect(out.limitedAt?.toISOString()).toBe(now.toISOString());
  });

  it('does NOT overwrite limitedAt once already limited', () => {
    const firstLimitedAt = D('2026-06-18T11:30:00Z');
    const out = computeFreeDailyLimit({
      ...base,
      now: D('2026-06-18T12:00:00Z'),
      deltaSeconds: 30,
      usedSeconds: 400,
      resetAt: D('2026-06-18T17:00:00Z'),
      limited: true,
      limitedAt: firstLimitedAt,
    });
    expect(out.limited).toBe(true);
    expect(out.limitedAt?.toISOString()).toBe(firstLimitedAt.toISOString());
    expect(out.usedSeconds).toBe(430);
  });

  it('ANTI-HACK: now < resetAt stays limited even if device claims a new day', () => {
    // User hết quota, đổi đồng-hồ/tz device để "qua ngày". serverNow vẫn TRƯỚC
    // mốc resetAt tuyệt đối → KHÔNG reset.
    const out = computeFreeDailyLimit({
      ...base,
      now: D('2026-06-18T16:59:59Z'), // 1s trước resetAt
      deltaSeconds: 10,
      usedSeconds: 380,
      resetAt: D('2026-06-18T17:00:00Z'),
      limited: true,
      limitedAt: D('2026-06-18T11:30:00Z'),
    });
    expect(out.limited).toBe(true);
    expect(out.usedSeconds).toBe(390);
    expect(out.resetAt?.toISOString()).toBe('2026-06-18T17:00:00.000Z');
  });

  it('resets when serverNow >= resetAt (genuine new day): counter 0, limited false, new resetAt', () => {
    const out = computeFreeDailyLimit({
      ...base,
      now: D('2026-06-18T17:00:00Z'), // == resetAt → đã qua ngày THẬT theo giờ server
      deltaSeconds: 30,
      usedSeconds: 380,
      resetAt: D('2026-06-18T17:00:00Z'),
      limited: true,
      limitedAt: D('2026-06-18T11:30:00Z'),
    });
    expect(out.usedSeconds).toBe(30); // reset 0 rồi +30
    expect(out.limited).toBe(false);
    expect(out.limitedAt).toBeNull();
    // resetAt mới = nửa đêm kế tiếp tính từ now mới
    expect(out.resetAt?.toISOString()).toBe('2026-06-19T17:00:00.000Z');
  });

  it('ignores non-positive / non-finite delta (no negative drift)', () => {
    const out = computeFreeDailyLimit({
      ...base,
      now: D('2026-06-18T11:00:00Z'),
      deltaSeconds: -50,
      usedSeconds: 100,
      resetAt: D('2026-06-18T17:00:00Z'),
    });
    expect(out.usedSeconds).toBe(100);
  });
});

describe('freeDailyRemainingSeconds', () => {
  it('returns remaining, clamped at 0', () => {
    expect(freeDailyRemainingSeconds({ usedSeconds: 120 }, LIMIT)).toBe(180);
    expect(freeDailyRemainingSeconds({ usedSeconds: 380 }, LIMIT)).toBe(0);
    expect(freeDailyRemainingSeconds({ usedSeconds: 0 }, LIMIT)).toBe(300);
  });
});
