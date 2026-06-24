# FE BUG — Time Limit Daily (Free 5') reset về 5:00 khi thoát/vào lại

**Ngày:** 2026-06-24 · **Phạm vi:** FE iOS (`LINAOI_IOS`) · **BE-impact = 0** (backend đã đúng, KHÔNG cần đổi)

> ⚠️ **SUPERSEDED (2026-06-24) — ĐỪNG dùng phần "fix" của file này.** Chẩn đoán bên dưới ("FE đọc cache cũ / `end()` không persist / không sync từ BE") **đã bị BÁC**: code FE mới nhất ĐÃ persist + sync đúng. **Root cause THẬT = TRIAL-BYPASS** — FE hiện countdown free-daily TRONG lúc Premium Trial, lúc đó BE trả `notLimited=300` mỗi lần (đúng logic trial). Fix = FE ẩn countdown khi `premiumTrial.active`. → Xem **[`FE_BUG_freedaily_countdown_during_trial.md`](./FE_BUG_freedaily_countdown_during_trial.md)**. (Giữ file này chỉ để lưu vết; phần "BE trả `300−used` khi non-trial, verify now vs reset_at" vẫn đúng.)

---

## 1. Triệu chứng (user report — PROD)

User **Free** vào học Learning, đồng hồ đếm ngược **Time Limit Daily 5 phút**. Dùng một lúc (vd còn ~1:30), **thoát ra rồi vào lại** → countdown **reset về 5:00** thay vì tiếp tục từ thời gian còn lại. Lặp lại mỗi lần thoát/vào.

---

## 2. Kết luận điều tra: **BE ĐÚNG — lỗi nằm ở FE**

Đã verify trên DB PROD thật (user `092f3540-…`):

| Dữ kiện live | Giá trị |
|---|---|
| `server now()` | `2026-06-24 02:34 UTC` |
| `users.free_daily_reset_at` | `2026-06-24 17:00 UTC` (= 00:00 giờ VN, nửa đêm KẾ tiếp) |
| `now >= reset_at` ? | **FALSE** (02:34 < 17:00) → lazy-reset KHÔNG fire |
| `users.free_daily_used_seconds` | **210** (đã persist đúng, KHÔNG về 0) |
| **BE trả `freeDailyLimit.remainingSeconds`** | `300 − 210 = ` **90** |

→ Backend `getFreeDailyLimitState` (`backend/src/modules/user/services/user.service.ts:202-253`) trả về **đúng 90 giây** (1:30), **KHÔNG reset**. Nhánh lazy-reset trả `remainingSeconds=300` (`user.service.ts:239-242`) **chỉ chạy khi đã qua mốc `reset_at` = nửa đêm VN** — đúng nghiệp vụ "sang ngày mới". Giờ test chưa tới mốc đó nên BE trả số dư thật.

**Giả thuyết "BE trả remainingSeconds bị reset" → SAI.** BE trả số dư đã trừ chính xác. `used_seconds=210` chứng minh BE nhận & cộng dồn thời gian dùng đúng.

---

## 3. Cơ chế lỗi ở FE (root cause)

Đường khởi tạo đồng hồ khi vào màn học (file: `LINAOI_IOS/Models/Managers/LearnLimitTimeService.swift`):

```swift
// LearnLimitTimeService.start()  (~line 47)
func start() {
    refreshRemainingTimeFromSession()   // <-- lấy giá trị khởi tạo countdown
    ...
}

// refreshRemainingTimeFromSession()  (~line 91)
func refreshRemainingTimeFromSession() {
    if PermissionManager.shared.isPremium { setRemainingTime(nil); return }
    setRemainingTime(SessionService.shared.getFreeDailyLimitRemainingSeconds() ?? 0)  // <-- ĐỌC CACHE
}
```

`getFreeDailyLimitRemainingSeconds()` (`SessionService.swift`) đọc **cache local** `info?.cacheInfo?.userInfo?.freeDailyLimitRemainingSeconds`.

**Vấn đề:**
1. Khi **thoát** session (`LearnLimitTimeService.end()`): đồng hồ local đã giảm xuống (vd 90s) NHƯNG **không ghi lại** giá trị này vào `SessionService`, cũng **không** đẩy lên BE qua đường freeDailyLimit.
2. Thời gian dùng được gửi lên BE qua đường **khác** (`LearnTimeTracking.end()` → `sendLearningTime()`), BE cộng `used_seconds=210` + **response `UpdateLearnTimeResponse.freeDailyLimit` có `remainingSeconds=90`** — NHƯNG FE **không dùng** field này để cập nhật `SessionService.freeDailyLimitRemainingSeconds`.
3. Khi **vào lại** (`start()` → `refreshRemainingTimeFromSession()`): đọc lại cache `SessionService` **vẫn là giá trị cũ** (vd 300 từ lần load profile đầu ngày) → countdown reset 5:00.

> Tóm lại: countdown đếm ngược thuần local, nhưng **không bao giờ đồng bộ ngược về `SessionService` và không lấy `remainingSeconds` TƯƠI từ BE** mỗi lần vào màn → luôn khởi tạo lại từ cache cũ.

---

## 4. BE đã cung cấp sẵn `remainingSeconds` tươi ở các response sau (FE chỉ cần đọc):

Struct: `UserProfileFreeDailyLimit` (`Domain/Entities/Models/Response/UserProfileResponse.swift:135`)
```swift
struct UserProfileFreeDailyLimit: Codable {
    let limited, limitedAt, usedSeconds, limitSeconds, remainingSeconds, resetAt
}
```

Field `freeDailyLimit` (shape trên) **đã có trong CẢ 4 response mà FE gọi quanh lúc bắt đầu/kết thúc session** (BE bổ sung 2026-06-18 + 2026-06-20):
- `POST /token-livekit/generate-learn-path` (và generate-demo / generate-free-talk / generate-role-play / generate-translate) — gọi **ngay khi bắt đầu** mỗi session.
- `GET /profiles/user/:userId` — `freeDailyLimit` luôn tươi (đọc DB trực tiếp, không cache).
- `PATCH /users/:id/time` → `UpdateLearnTimeResponse.freeDailyLimit` — gọi khi cập nhật thời gian học.

→ **Mọi lúc vào màn học, FE đều vừa gọi 1 trong các API trên** ⇒ đã có sẵn `remainingSeconds` đúng (90) trong response, chỉ cần wire vào `SessionService` TRƯỚC khi khởi tạo countdown.

---

## 5. Phương án vá (FE, chọn 1 hoặc kết hợp 1+3)

**① (KHUYẾN NGHỊ) Cập nhật `SessionService` từ `freeDailyLimit` TƯƠI trước khi đọc countdown.**
Tại nơi nhận response token-livekit / getUserProfile / updateLearnTime, gọi `SessionService.shared.updateFreeDailyLimit(response.freeDailyLimit)` (hàm đã có, `SessionService.swift:345`) **TRƯỚC** khi `LearnLimitTimeService.start()` chạy. Đảm bảo thứ tự: nhận response → update SessionService → start countdown → `refreshRemainingTimeFromSession()` đọc được 90.

**② Lấy thẳng `remainingSeconds` từ response token-livekit khi vào màn học**
Nếu màn học có sẵn response token-livekit (chứa `freeDailyLimit.remainingSeconds`), truyền thẳng giá trị đó vào `setRemainingTime(...)` thay vì đọc cache `SessionService`.

**③ (belt-and-suspenders) Persist giá trị local khi thoát**
Trong `LearnLimitTimeService.end()`, ghi `remainingTime` hiện tại trở lại `SessionService.setFreeDailyLimitRemainingSeconds(...)` để re-entry liền mạch ngay cả khi chưa kịp gọi API.

> ⚠️ KHÔNG hardcode 300/5:00 ở bất kỳ nơi khởi tạo nào. Luôn lấy từ `freeDailyLimit.remainingSeconds` của BE.

---

## 6. Verify sau khi FE sửa

1. User Free, `reset_at` còn ở tương lai (chưa qua nửa đêm VN).
2. Vào học, để countdown chạy xuống ~1:30 (dùng ~3.5'). Thoát ra.
3. Vào lại màn học → countdown phải hiện **~1:30** (tiếp tục), KHÔNG phải 5:00.
4. Khi đếm về 0 → bị chặn vào AI (popup hết quota) — đúng như BE `limited=true`.
5. Qua nửa đêm VN (mốc `reset_at`) → vào học lại → countdown reset 5:00 (đúng — ngày mới).

**BE đối chiếu (không cần đổi):** `GET /profiles/user/:userId` → `freeDailyLimit.remainingSeconds` phải khớp đúng `300 − used_seconds` (khi chưa qua `reset_at`).

---

## 7. Lưu ý

- Lỗi này KHÔNG phải regression của backend; là gap đồng bộ cache phía FE từ khi feature Free-daily-limit ra đời (2026-06-18). BE đã cung cấp đủ field từ đó.
- `LearnLimitTimeService` (đếm ngược 5') và `LearnTimeTracking` (gửi thời gian học lên BE) là **2 service tách biệt** — đảm bảo đường `LearnTimeTracking`/token-livekit cập nhật ngược `SessionService.freeDailyLimit` để `LearnLimitTimeService` đọc đúng.
