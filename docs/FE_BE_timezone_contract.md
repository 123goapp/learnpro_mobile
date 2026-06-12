# CHỐT cơ chế đồng bộ MÚI GIỜ (FE ↔ BE) — user toàn cầu

Ngày: 2026-06-12. Áp dụng cho **user toàn thế giới** (mọi múi giờ, gồm lệch nửa giờ + DST).

## Vấn đề hiện tại (đã audit code + DB)
- FE đang bắn chuỗi offset theo **LOCALE của máy** → DB có `GMT+7` và **`غرينتش+7`** ("GMT" tiếng Ả Rập).
- BE parse bằng regex `^GMT([+-])(\d{1,2})$` + default **GMT+7 hardcode** ở 3 nơi (streak/coin/support-chat) →
  fail với: chuỗi locale, `GMT+07:00`, lệch nửa giờ (`GMT+5:30` Ấn Độ), IANA → **rơi về GMT+7 SAI** cho user ngoài VN.

## CHỐT: FE gửi **IANA Time Zone Identifier**
Lý do chọn IANA (vd `Asia/Ho_Chi_Minh`, `America/New_York`, `Asia/Kolkata`, `Asia/Kathmandu`):
- **Locale-independent**: iOS `TimeZone.current.identifier` LUÔN trả tên IANA chuẩn (không bị dịch như "GMT").
- Xử lý **DST tự động** (offset đổi theo mùa) — bắt buộc cho US/EU/AU.
- Hỗ trợ **lệch nửa giờ / 45 phút** (Ấn Độ +5:30, Nepal +5:45) mà offset-giờ-nguyên không làm được.
- 1 giá trị duy nhất, không nhập nhằng.

### FE phải làm (iOS)
1. **Login** (`/auth/login-social`, `/auth/login-device`): field `timeZone` = `TimeZone.current.identifier`
   (vd `"Asia/Ho_Chi_Minh"`). **KHÔNG** gửi `"GMT+7"` / chuỗi localized nữa.
2. **Bổ sung (khuyến nghị)**: gửi kèm `utcOffsetMinutes` = `TimeZone.current.secondsFromGMT()/60` (số nguyên, vd `420`)
   làm fallback — BE chấp nhận cả hai.
3. **Header per-request** cho endpoint streak (`/streak/...`): `x-timezone: <IANA identifier>` (thay vì "GMT+7").
4. Cập nhật lại `timeZone` mỗi lần login (user có thể đi du lịch / đổi máy).

## BE đã sẵn sàng (đã code + test)
- **1 util duy nhất** `src/common/utils/timezone.util.ts` — `getLocalMoment / getLocalDateKey / getLocalDayRangeUtc / parseOffsetMinutes`. Nhận MỌI format theo thứ tự ưu tiên:
  1. **IANA** (`moment.tz` — DST-aware) ← FE nên gửi cái này
  2. **offset phút** thuần (`"420"`, `"-300"`)
  3. **"GMT±H[:MM]" / "UTC±..." / chuỗi locale** (bóc dấu+giờ+phút ở cuối, kể cả `غرينتش+7`)
  4. không nhận dạng → **DEFAULT = `UTC`** (env `DEFAULT_TIMEZONE`, đổi từ GMT+7 → UTC cho global)
- **Single source of truth = `users.time_zone`** (set khi login). Header `x-timezone` chỉ override khi cần.
- Đã refactor `streak.service` + `coin.service` (daily-login) dùng util — bỏ 3 parser trùng + GMT+7 hardcode.
- ⚠️ Tương thích ngược: data cũ `"GMT+7"` / `"غرينتش+7"` vẫn parse đúng (+420) → không vỡ khi FE chưa kịp đổi.

## Luồng "hôm nay" sau khi chốt
`new Date()` (UTC, server) → `getLocalMoment(now, user.timeZone)` → ngày lịch ĐỊA PHƯƠNG của user →
streak/daily-login/“học hôm nay” tính đúng theo nửa đêm bản địa của TỪNG user toàn cầu.

## Việc còn lại (sau khi FE đổi sang IANA)
- (BE) cân nhắc migrate `support-chat.service` + các chỗ hiển thị thời gian sang cùng util (đồng bộ format).
- (BE) audit các mốc ngày khác nếu cần theo lịch user: premium-trial expiry, progress week/month (hiện theo UTC — chấp nhận được, không phải "today"-critical).
- KHÔNG cần đổi DB schema (`users.time_zone varchar(20)` đủ chứa IANA dài hơn? → IANA có thể >20 ký tự,
  vd `America/Argentina/Buenos_Aires` (28). **CẦN nới cột `time_zone` lên varchar(64)** — migration additive.)
```
