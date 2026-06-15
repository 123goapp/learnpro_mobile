import moment from 'moment-timezone';

/**
 * Đồng bộ múi giờ user toàn cầu (2026-06-12).
 *
 * FE bắn `timeZone` khi login (lưu `users.time_zone`). TRƯỚC ĐÂY mỗi module
 * (streak/coin/support-chat) tự parse bằng regex `^GMT([+-])(\d{1,2})$` +
 * default 'GMT+7' hardcode → fail với: IANA ("Asia/Kolkata"), lệch NỬA GIỜ
 * ("GMT+5:30" Ấn Độ), offset zero-pad ("GMT+07:00"), hoặc chuỗi theo LOCALE
 * máy ("غرينتش+7" = GMT tiếng Ả Rập) → rơi về GMT+7 SAI cho user toàn cầu.
 *
 * Util DUY NHẤT này nhận MỌI format và quy về 1 moment local:
 *   1. IANA name  → `moment.tz(name)`  (chuẩn nhất: DST + lệch nửa/45 phút)
 *   2. offset PHÚT thuần ("420","-300","330") → utcOffset
 *   3. "GMT±H[:MM]" / "UTC±..." / chuỗi locale → bóc dấu+giờ+phút ở cuối chuỗi
 *   4. không parse được → DEFAULT_TIMEZONE (env, mặc định 'UTC' cho global)
 */
export const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE || 'UTC';

const MAX_OFFSET_MIN = 14 * 60;

/** Bóc offset (PHÚT) từ chuỗi offset/GMT/locale; null nếu không nhận dạng được. */
export function parseOffsetMinutes(input?: string | null): number | null {
  const s = (input ?? '').replace(/\s+/g, '');
  if (!s) return null;
  // offset phút thuần: "420", "-300"
  if (/^[+-]?\d{1,4}$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) && Math.abs(n) <= MAX_OFFSET_MIN ? n : null;
  }
  // "GMT+7" / "GMT+05:30" / "UTC-3" / "غرينتش+7" → bóc ([+-])(HH)(:?MM) ở cuối
  const m = s.match(/([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (m) {
    const sign = m[1] === '-' ? -1 : 1;
    const h = Number(m[2]);
    const mm = Number(m[3] ?? 0);
    if (h <= 14 && mm < 60) {
      const off = sign * (h * 60 + mm);
      return Math.abs(off) <= MAX_OFFSET_MIN ? off : null;
    }
  }
  return null;
}

/**
 * Hợp nhất 2 nguồn timezone FE gửi về 1 chuỗi lưu `users.time_zone`:
 *   1. Ưu tiên `timeZone` (IANA `TimeZone.current.identifier` — DST-aware, tính
 *      lại offset mỗi query) NẾU parse được.
 *   2. Fallback `utcOffsetMinutes` (số nguyên = `secondsFromGMT()/60`, vd 420) —
 *      BẤT BIẾN với locale/parse lỗi (chống ca "GMT+7"/"غرينتش+7" mangled). Lưu
 *      dạng chuỗi số ("420") mà `parseOffsetMinutes` đọc được.
 *   3. Giữ raw `timeZone` (kể cả không parse được) để tương thích ngược.
 * Trả null khi cả hai vắng.
 */
export function resolveTimeZoneInput(
  timeZone?: string | null,
  utcOffsetMinutes?: number | null,
): string | null {
  const tz = (timeZone ?? '').trim();
  // timeZone hợp lệ = IANA (moment-timezone, DST-aware) HOẶC offset/GMT parse được.
  if (tz && (moment.tz.zone(tz) || parseOffsetMinutes(tz) !== null)) return tz;
  if (
    typeof utcOffsetMinutes === 'number' &&
    Number.isFinite(utcOffsetMinutes) &&
    Math.abs(utcOffsetMinutes) <= MAX_OFFSET_MIN
  ) {
    return String(Math.trunc(utcOffsetMinutes));
  }
  return tz || null;
}

/** Trả về Moment ở GIỜ ĐỊA PHƯƠNG của user cho `date`, theo timeZone bất kỳ. */
export function getLocalMoment(date: Date, raw?: string | null): moment.Moment {
  const input = (raw ?? '').trim();
  // 1. IANA (DST-aware)
  if (input && moment.tz.zone(input)) {
    return moment(date).tz(input);
  }
  // 2/3. offset
  const off = parseOffsetMinutes(input);
  if (off !== null) {
    return moment(date).utcOffset(off);
  }
  // 4. default
  if (moment.tz.zone(DEFAULT_TIMEZONE)) {
    return moment(date).tz(DEFAULT_TIMEZONE);
  }
  return moment(date).utcOffset(parseOffsetMinutes(DEFAULT_TIMEZONE) ?? 0);
}

/** "YYYY-MM-DD" theo lịch ĐỊA PHƯƠNG của user. */
export function getLocalDateKey(date: Date, raw?: string | null): string {
  return getLocalMoment(date, raw).format('YYYY-MM-DD');
}

/** Mốc đầu/cuối NGÀY (theo lịch local) quy về UTC Date — cho truy vấn theo ngày. */
export function getLocalDayRangeUtc(now: Date, raw?: string | null): { start: Date; end: Date } {
  const local = getLocalMoment(now, raw);
  return {
    start: local.clone().startOf('day').toDate(),
    end: local.clone().endOf('day').toDate(),
  };
}
