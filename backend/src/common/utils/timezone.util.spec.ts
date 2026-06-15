/**
 * Bug 2026-06-12: đồng bộ múi giờ user TOÀN CẦU. Util phải nhận mọi format FE
 * có thể bắn (IANA / offset phút / GMT±H:MM / chuỗi locale) và quy về local key
 * đúng, kể cả lệch NỬA GIỜ + DST + chuỗi tiếng Ả Rập.
 */
import {
  parseOffsetMinutes,
  getLocalDateKey,
  getLocalMoment,
  resolveTimeZoneInput,
} from './timezone.util';

describe('timezone.util — global timezone resolution', () => {
  // 2026-06-12T18:00:00Z (UTC 18:00)
  const refUtc = new Date('2026-06-12T18:00:00.000Z');

  describe('parseOffsetMinutes', () => {
    it('offset phút thuần', () => {
      expect(parseOffsetMinutes('420')).toBe(420);
      expect(parseOffsetMinutes('-300')).toBe(-300);
      expect(parseOffsetMinutes('330')).toBe(330); // India +5:30
    });
    it('GMT±H / ±HH:MM / zero-pad', () => {
      expect(parseOffsetMinutes('GMT+7')).toBe(420);
      expect(parseOffsetMinutes('GMT+07:00')).toBe(420);
      expect(parseOffsetMinutes('GMT+5:30')).toBe(330);
      expect(parseOffsetMinutes('UTC-3')).toBe(-180);
    });
    it('chuỗi theo LOCALE (Ả Rập "غرينتش+7") vẫn bóc được +7', () => {
      expect(parseOffsetMinutes('غرينتش+7')).toBe(420);
    });
    it('không nhận dạng → null', () => {
      expect(parseOffsetMinutes('')).toBeNull();
      expect(parseOffsetMinutes('hello')).toBeNull();
      expect(parseOffsetMinutes(null)).toBeNull();
    });
  });

  describe('getLocalDateKey', () => {
    it('GMT+7: 18:00Z → 01:00 ngày HÔM SAU (13)', () => {
      expect(getLocalDateKey(refUtc, 'GMT+7')).toBe('2026-06-13');
    });
    it('offset phút 420 = GMT+7', () => {
      expect(getLocalDateKey(refUtc, '420')).toBe('2026-06-13');
    });
    it('IANA Asia/Ho_Chi_Minh = GMT+7', () => {
      expect(getLocalDateKey(refUtc, 'Asia/Ho_Chi_Minh')).toBe('2026-06-13');
    });
    it('IANA lệch nửa giờ Asia/Kolkata (+5:30): 18:00Z → 23:30 cùng ngày', () => {
      expect(getLocalDateKey(refUtc, 'Asia/Kolkata')).toBe('2026-06-12');
    });
    it('America/New_York (âm): 18:00Z → 14:xx cùng ngày', () => {
      expect(getLocalDateKey(refUtc, 'America/New_York')).toBe('2026-06-12');
    });
    it('chuỗi Ả Rập "غرينتش+7" → đúng như GMT+7', () => {
      expect(getLocalDateKey(refUtc, 'غرينتش+7')).toBe('2026-06-13');
    });
    it('rỗng/garbage → DEFAULT (UTC) → giữ ngày UTC 12', () => {
      expect(getLocalDateKey(refUtc, null)).toBe('2026-06-12');
      expect(getLocalDateKey(refUtc, 'xyz')).toBe('2026-06-12');
    });
  });

  it('getLocalMoment trả Moment đúng offset (Kolkata +330 phút)', () => {
    expect(getLocalMoment(refUtc, 'Asia/Kolkata').utcOffset()).toBe(330);
    expect(getLocalMoment(refUtc, 'GMT+5:30').utcOffset()).toBe(330);
  });

  // 2026-06-14: FE gửi KÈM utcOffsetMinutes (số nguyên) bên cạnh IANA timeZone.
  describe('resolveTimeZoneInput (đồng nhất timeZone + utcOffsetMinutes)', () => {
    it('ưu tiên timeZone IANA khi parse được (DST-aware)', () => {
      expect(resolveTimeZoneInput('Asia/Bangkok', 420)).toBe('Asia/Bangkok');
      // timeZone parse được → bỏ qua offset kể cả khi offset lệch
      expect(resolveTimeZoneInput('Asia/Kolkata', 0)).toBe('Asia/Kolkata');
    });

    it('fallback utcOffsetMinutes khi timeZone vắng/không parse được', () => {
      expect(resolveTimeZoneInput(null, 420)).toBe('420');
      expect(resolveTimeZoneInput(undefined, -300)).toBe('-300');
      expect(resolveTimeZoneInput('not-a-zone-xyz', 330)).toBe('330'); // garbage → offset cứu
    });

    it('offset đọc lại được qua parseOffsetMinutes (vòng khép kín)', () => {
      const stored = resolveTimeZoneInput(null, 420);
      expect(parseOffsetMinutes(stored)).toBe(420);
    });

    it('cả hai vắng → null; offset out-of-range bỏ qua', () => {
      expect(resolveTimeZoneInput(null, null)).toBeNull();
      expect(resolveTimeZoneInput('', undefined)).toBeNull();
      expect(resolveTimeZoneInput(null, 99999)).toBeNull(); // > MAX → bỏ
    });

    it('giữ raw timeZone không parse được khi không có offset (tương thích ngược)', () => {
      expect(resolveTimeZoneInput('GMT+7', undefined)).toBe('GMT+7');
    });
  });
});
