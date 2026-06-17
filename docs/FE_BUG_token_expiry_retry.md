# FE Handoff — JWT expiry + 401 retry (LearnPath / RolePlay / Speak không load data sau khi mở app vài tiếng)

> **Người nhận**: team FE iOS (`Learpro_product_mobile_V2/FE_mobile_IOS_Linaoi`)
> **BE-impact**: 0 — không cần đổi backend (đã verify cơ chế `/auth/refresh` chạy đúng trên DEV).
> **Liên quan §6 2026-06-05** ("Thi thoảng không thấy data học liệu, vào lại 1-2 lần thì hiện"). BE đã mitigate (`JWT_EXPIRES_IN=1h` trên PROD), nhưng gốc rễ ở FE — cần đóng dứt điểm tại đây.

---

## 1. Triệu chứng

User thoát hẳn app vài tiếng → mở lại → các tab Học tập (LearnPath) / Nhập vai / Nói hiện trống / báo lỗi API. **Thoát ra vào lại 1 lần** → hiển thị bình thường.

User ID đã gặp gần đây: `88de1e7e-c…` (BachNX).

## 2. Gốc rễ

JWT access token trên BE có `JWT_EXPIRES_IN=15m` (DEV) / `1h` (PROD). Sau khi app background vài tiếng, token **chắc chắn đã hết hạn**. Backend `AuthGuard.verifyAsync` → ném 401 (`TokenExpiredError`). Refresh token (7 ngày) vẫn còn nhưng FE **không tự refresh + retry** cho request bị 401 ⇒ FE nhận lỗi → màn trống.

## 3. Hiện trạng FE (đã có gì + thiếu gì)

### ✅ Đã có
- `SessionInfoModel` lưu cả `accessToken` + `refreshToken`.
- `EndPoint.refreshToken` → `POST /learn-pro/v1/auth/refresh` (đã trong whitelist không cần Authorization).
- `RefreshTokenBody` model.
- `SessionService.reloadRefreshToken()` (private) — gọi `/auth/refresh` bằng `refreshToken`, set token mới vào `SessionInfoModel`.
- `SessionService.refreshLoop()` — `Task` vô hạn, sleep 14 phút → gọi `reloadRefreshToken()`. Được trigger sau login (`AuthService.swift:133, 322`).

### 🔴 Thiếu (gây bug)

| # | Chỗ | Vấn đề |
|---|-----|--------|
| **A** | `Domain/Entities/API/APIService.swift` (4 hàm `request*` + `requestRawString*`) | URLSession ném thẳng `APIError.httpError` khi status != 2xx. **Không bắt 401 → không refresh → không retry** request gốc. |
| **B** | `Application/AppDelegate/SceneDelegate.swift:34-39` `sceneDidBecomeActive` | Body chỉ có `// TODO: DidBecomeActive`. App từ background về foreground **KHÔNG re-fetch token**. |
| **C** | `Models/Managers/SessionService.swift:576` `refreshLoop` | `waitBeforeRefresh = true` ngay từ đầu → mỗi lần `startRefreshLoop()` **ngủ 14 phút TRƯỚC** rồi mới refresh lần đầu. Cộng với việc `Task.sleep` bị iOS suspend khi app background lâu → khi foreground, cửa sổ "token đã hết — loop chưa fire" rất dễ trúng. |

→ **(A) là gốc rễ — phải có**, (B) + (C) là phụ trợ.

---

## 4. Patch chi tiết

### Patch A (BẮT BUỘC) — Interceptor 401-retry trong `APIService.swift`

**Mục tiêu:** mỗi request `2xx`-fail vì 401 → tự `reloadRefreshToken()` → retry request gốc **đúng 1 lần** với header `Authorization` mới. Refresh fail → ném 401 như cũ (FE chuyển logout flow).

**Bước A1.** Trong `SessionService.swift`, **expose** `reloadRefreshToken` (đang `private`) để APIService gọi được. Đề xuất giữ tên cũ + thêm wrapper public:

```swift
// SessionService.swift — thêm vào extension (NGOÀI extension chứa refreshLoop):
extension SessionService {
    /// Force-refresh accessToken bằng refreshToken hiện có. Dùng cho:
    ///  - 401-interceptor ở APIService (refresh + retry request gốc)
    ///  - sceneDidBecomeActive (foreground sau background lâu)
    /// Trả về true nếu refresh thành công, false nếu không có refreshToken hoặc
    /// /auth/refresh chính nó trả 401 (refresh token hết hạn → FE phải logout).
    @discardableResult
    func refreshAccessTokenNow() async -> Bool {
        do {
            try await reloadRefreshToken()
            return true
        } catch {
            logDebug(.error, "Force-refresh failed: \(error.localizedDescription)")
            return false
        }
    }
}
```

**Bước A2.** Trong `APIService.swift`, thay 6 method (`request<T>` × 2, `request` × 2, `requestRawString` × 2, và `requestSSEStream` nếu cần) bằng wrapper qua helper chung. Pattern (áp cho method đầu tiên — apply tương tự cho các method còn lại):

```swift
// APIService.swift — sửa method `request<T: Codable>(from:body:timeout:)` (dòng 11):
func request<T: Codable>(from endPoint: EndPoint, body: Data? = nil, timeout: TimeInterval? = nil) async throws -> T {
    return try await executeWithRetryOn401(endPoint: endPoint) {
        try await self.performRequest(from: endPoint, body: body, timeout: timeout)
    }
}

/// Tách phần "execute 1 lần" ra (nguyên logic cũ).
private func performRequest<T: Codable>(from endPoint: EndPoint, body: Data?, timeout: TimeInterval?) async throws -> T {
    // ... (giữ NGUYÊN body cũ từ dòng 12-50)
}

/// Helper dùng cho MỌI method public của APIService — bắt 401 → refresh → retry 1 lần.
private func executeWithRetryOn401<T>(
    endPoint: EndPoint,
    action: @escaping () async throws -> T
) async throws -> T {
    do {
        return try await action()
    } catch let APIError.httpError(statusCode, _) where statusCode == 401 {
        // Endpoint refreshToken bản thân nó 401 → KHÔNG retry (tránh loop vô hạn);
        // refresh token đã hết hạn → ném tiếp để upstream chuyển logout flow.
        guard endPoint != .refreshToken else { throw APIError.httpError(statusCode: 401, data: nil) }

        let refreshed = await SessionService.shared.refreshAccessTokenNow()
        guard refreshed else {
            // Refresh fail → giữ nguyên 401 để upstream xử lý (vd: AppRouter→Login).
            throw APIError.httpError(statusCode: 401, data: nil)
        }
        // Retry ĐÚNG 1 LẦN với token mới (EndPoint.headers tự lấy accessToken mới).
        return try await action()
    }
}
```

> **Lưu ý EndPoint:** trong `EndPoint.headers` (dòng 447), Authorization được build TỪ `SessionService.shared.getAccessToken()` mỗi lần gọi — nên retry lần 2 sẽ tự lấy token MỚI sau khi refresh, không phải sửa thêm.

**Bước A3.** Áp cùng pattern cho 5 method còn lại:
- `func request(from:body:timeout:) async throws` (no return)
- `func request<T>(from:multipartBody:timeout:) async throws -> T`
- `func request(from:multipartBody:timeout:) async throws` (no return)
- `func requestRawString(from:body:timeout:) async throws -> String`
- `func requestRawString(from:multipartBody:timeout:) async throws -> String`
- `requestSSEStream` — SSE stream khó retry mid-stream; OK để chỉ refresh + báo upstream tự gọi lại (đề xuất giữ logic cũ, chỉ thêm `refreshAccessTokenNow()` trước khi throw 401).

### Patch B (KHUYẾN NGHỊ) — Foreground re-refresh trong `SceneDelegate.swift`

**Mục tiêu:** app từ background ≥ 5 phút → foreground → re-fetch token NGAY (không chờ loop).

```swift
// SceneDelegate.swift:34
func sceneDidBecomeActive(_ scene: UIScene) {
    guard App.shared.isBecomeActive() else { return }
    // 2026-06-15: app background vài tiếng → token CŨ hết hạn → API 401 → màn trống.
    // Refresh ngay khi foreground để request đầu tiên dùng token mới.
    // Patch A đã bao 401-retry an toàn; đây là proactive để tránh latency của
    // 1 lần 401-bounce. Best-effort: lỗi swallow (Patch A vẫn cứu).
    Task {
        await SessionService.shared.refreshAccessTokenNow()
    }
}
```

(Tuỳ chọn) Chỉ refresh khi app đã background ≥ N phút (vd 5'): lưu `lastBackgroundedAt` trong `sceneWillResignActive`, so sánh `Date().timeIntervalSince(lastBackgroundedAt) > 300` ở `sceneDidBecomeActive` mới refresh. Tránh refresh thừa khi user chỉ chuyển nhanh giữa apps.

### Patch C (TÙY CHỌN) — Refresh ngay lần đầu trong `refreshLoop`

```swift
// SessionService.swift:573
private func refreshLoop() {
    refreshTask?.cancel()
    refreshTask = Task { [weak self] in
        var waitBeforeRefresh = false   // ← TRƯỚC: true. Sửa thành false → lần đầu refresh NGAY rồi mới sleep.
        while !Task.isCancelled {
            // ... giữ nguyên
        }
    }
}
```

> Nếu đã có Patch B (foreground refresh), Patch C có thể bỏ — vì lúc app sống refresh-loop đủ; lúc background xong foreground thì B lo. Tuy nhiên C 1-dòng, không hại.

---

## 5. Verify (sau khi FE apply)

### Manual test
1. Login → đợi 16 phút (token 15m DEV / 1h PROD) → bấm vào Học tập → **phải hiện data** (Patch A: 401 → refresh → retry).
2. Background app (Home) → đợi 16 phút+ → foreground → **không phải đợi 1-2 giây trống** rồi mới hiện (Patch B/C: refresh ngay lúc foreground).
3. Kill app hẳn → mở lại → vẫn login thành công, không yêu cầu nhập lại (refresh token 7 ngày).
4. **Negative test**: đợi 7+ ngày → mở app → refresh token hết → API 401, refresh 401 → app chuyển màn Login (logout flow). KHÔNG bị stuck.

### Charles / Proxy
Theo dõi network để xác nhận sequence sau 401:
```
GET /learning           → 401  (token cũ)
POST /auth/refresh      → 200  (set token mới)
GET /learning (retry)   → 200  (token mới)
```

### Tracking
`TrackingService.trackBackendAPIError` đang gửi mọi 401. Sau khi FE apply, kỳ vọng số lượng `errorCode=401` giảm mạnh (chỉ còn các ca refresh token hết hẳn).

---

## 6. Anti-regression — đừng làm gì

- **Không bỏ `refreshLoop` 14-phút hiện có** — nó là proactive layer cho trường hợp app sống lâu mà KHÔNG idle. Giữ song song với Patch A (reactive layer).
- **Không thay đổi `EndPoint.refreshToken`** (đã trong whitelist không cần Authorization, dòng 276/454). Nếu nó trở thành route yêu cầu token → loop chết.
- **Không retry > 1 lần** cho 1 request. Pattern `executeWithRetryOn401` chỉ retry MỘT lần — nếu lần 2 vẫn 401 (refresh fail) → ném ra để upstream chuyển logout. Retry nhiều lần với refresh token hết hạn = loop vô hạn.

---

## 7. Đóng task

Sau khi FE apply + verify xong, báo lại BE để hạ `JWT_EXPIRES_IN` về **15m** (chặt bảo mật hơn 1h hiện tại — token stateless không thu hồi được giữa chừng, ngắn càng tốt). Update §6 trong `linaoi-v3/CLAUDE.md` để đóng row §6 2026-06-05.
