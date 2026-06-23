# Handoff FE — Single-device (1 thiết bị/lúc) + logout phải gọi BE

> 2026-06-23. Yêu cầu: **1 user chỉ login 1 thiết bị tại 1 thời điểm**. Máy đăng nhập TRƯỚC giữ session;
> máy MỚI login khi đã có máy active → **bị chặn** + popup "đã có thiết bị đăng nhập". KHÔNG force-login.

## BE đã làm (single-device block)
- Login (`/auth/login/device` + `/auth/login/social`) trên máy MỚI (deviceId khác) khi đã có session
  active → trả **`ACCOUNT_IN_USE` (HTTP 405)** → FE đã có sẵn `loginSocial` bắt 405 → `showSessionConflictPopup()`.
- Chặn STRICT (kể cả user mới `is_new=true`); cùng máy re-login (deviceId khớp) thì qua bình thường.
- Auto-takeover (bản sáng 2026-06-23 — máy mới đá máy cũ) đã **REVERT** (nó gây bug "2 máy login cùng lúc").

## FE PHẢI làm (bắt buộc để switch device sau logout)

### 1. `AuthService.logout()` (`:292`) — gọi BE `POST /auth/logout` TRƯỚC khi clear local
Hiện `logout()` chỉ `Auth.auth().signOut()` + `GIDSignIn.signOut()` + `SessionService.clear()` — **KHÔNG xoá
session BE** → session máy cũ kẹt 30 ngày → máy mới login vẫn 405 (kẹt vĩnh viễn). Thêm:

```swift
func logout() async {   // ⬅️ nên đổi sang async
    // (a) Báo BE xoá session (best-effort) — TRƯỚC khi clear token local (cần token còn hợp lệ).
    try? await apiService.request(from: .logout)   // POST /learn-pro/v1/auth/logout
    // (b) clear local như cũ:
    try? Auth.auth().signOut()
    GIDSignIn.sharedInstance.signOut()
    SessionService.shared.clear()
}
```
- Thêm `case logout` vào `EndPoint.swift` → `POST /learn-pro/v1/auth/logout`, **gắn Authorization Bearer**
  (BE lấy `sub`/`sessionId`/`deviceCategory` từ JWT, KHÔNG cần body).
- BE trả `{success:true}` khi xoá; nếu token đã hết hạn → BE 401 (session không xoá) → cân nhắc refresh token
  trước khi logout, hoặc chấp nhận edge này (hiếm).

### 2. `SessionConflictPopupView` — nút "Switch to other device" (KHÔNG force-login)
User chốt **chỉ chặn, KHÔNG force-login**. Nút "Switch to other device" hiện là `// TODO` (gọi `logout()`):
- KHÔNG implement force-login (BE KHÔNG có endpoint takeover).
- Khuyến nghị: bỏ nút "Switch to other device", chỉ để 1 nút "OK/Đã hiểu" (đóng popup); HOẶC đổi text thành
  hướng dẫn "Đăng xuất ở thiết bị kia rồi thử lại". Popup chỉ thông báo + chặn.

## Luồng đúng sau khi xong
1. Máy A login → session A. 2. Máy B login → **405 → popup "Only one active session is allowed"** (B không vào).
3. Máy A bấm Đăng xuất → FE gọi BE logout → session A xoá. 4. Máy B login → **OK** (A đã logout).

## Trạng thái
- ✅ BE single-device block đã code (revert auto-takeover). ⏳ Chờ deploy DEV.
- ⏳ FE: (1) logout gọi BE — **bắt buộc**, nếu không có thì sau logout máy mới vẫn bị chặn. (2) chỉnh popup.
