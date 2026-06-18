import { getLocalMoment } from '../../../common/utils/timezone.util';

/**
 * Giới hạn FREE 5 phút AI / NGÀY — chống hack đổi đồng-hồ/tz trên device.
 *
 * Ý tưởng (chốt 2026-06-18):
 *  - Counter `usedSeconds` cộng dồn theo delta app gửi qua PATCH /users/:id/time.
 *  - Khi đủ `limitSeconds` (mặc định 300=5') → `limited=true` + ghi `limitedAt`
 *    (GIỜ SERVER, thời điểm chuyển trạng thái).
 *  - Reset KHÔNG dựa ngày/tz device. Lúc bắt đầu ngày, chốt sẵn mốc tuyệt đối
 *    `resetAt` = NỬA ĐÊM KẾ TIẾP theo tz user, quy ra UTC. Reset chỉ khi
 *    `serverNow >= resetAt`. Vì `resetAt` là mốc UTC đã chốt + so với giờ server
 *    → đổi NGÀY lẫn đổi TZ trên device đều vô hiệu (không kéo được serverNow).
 *  - tz CHỈ dùng để chọn "nửa đêm ở đâu" lúc tạo `resetAt`; sau đó không phụ
 *    thuộc tz nữa cho tới lần reset hợp lệ → tránh lỗ "đổi tz nhảy qua nửa đêm".
 *
 * Hàm THUẦN (không I/O) để test kỹ. Service chỉ map cột ↔ field rồi persist.
 */

export interface FreeDailyState {
  usedSeconds: number;
  resetAt: Date | null;
  limited: boolean;
  limitedAt: Date | null;
}

export interface FreeDailyComputeInput extends FreeDailyState {
  now: Date;
  timeZone?: string | null;
  deltaSeconds: number;
  limitSeconds: number;
}

/** Nửa đêm KẾ TIẾP theo lịch địa phương của user, trả về mốc UTC tuyệt đối. */
export function nextLocalMidnightUtc(now: Date, timeZone?: string | null): Date {
  return getLocalMoment(now, timeZone)
    .startOf('day')
    .add(1, 'day')
    .toDate();
}

/**
 * Tính trạng thái free-daily mới sau khi cộng `deltaSeconds`.
 * Trả về state mới (không mutate input).
 */
export function computeFreeDailyLimit(input: FreeDailyComputeInput): FreeDailyState {
  const { now, timeZone, deltaSeconds, limitSeconds } = input;
  const delta = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
  const limit = limitSeconds > 0 ? limitSeconds : 0;

  let usedSeconds = Number(input.usedSeconds) || 0;
  let resetAt = input.resetAt ? new Date(input.resetAt) : null;
  let limited = Boolean(input.limited);
  let limitedAt = input.limitedAt ? new Date(input.limitedAt) : null;

  // 1) Sang ngày mới (THEO GIỜ SERVER): resetAt chưa có HOẶC đã tới hạn → reset.
  const isNewDay = resetAt == null || now.getTime() >= resetAt.getTime();
  if (isNewDay) {
    usedSeconds = 0;
    limited = false;
    limitedAt = null;
    resetAt = nextLocalMidnightUtc(now, timeZone);
  }

  // 2) Cộng dồn thời lượng dùng AI trong ngày.
  usedSeconds += delta;

  // 3) Đủ ngưỡng → flip limited + ghi mốc chuyển trạng thái (giờ server). Chỉ
  //    ghi limitedAt LẦN ĐẦU chuyển true (không đè khi đã limited).
  if (limit > 0 && usedSeconds >= limit && !limited) {
    limited = true;
    limitedAt = now;
  }

  return { usedSeconds, resetAt, limited, limitedAt };
}

/** Số giây còn lại trong ngày (>=0). Dùng cho FE/agent hiển thị + chặn. */
export function freeDailyRemainingSeconds(
  state: Pick<FreeDailyState, 'usedSeconds'>,
  limitSeconds: number,
): number {
  return Math.max(0, limitSeconds - (Number(state.usedSeconds) || 0));
}
