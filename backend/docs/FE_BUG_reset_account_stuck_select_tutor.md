# FE BUG — Reset/Xóa tài khoản → KẸT ở màn Select Tutor (phải force-quit mới thoát)

> **Phân loại:** Lỗi **THUẦN FE (iOS)** — Backend đã verify ĐÚNG TUYỆT ĐỐI, **BE-impact = 0**.
> **Ngày điều tra:** 2026-06-25 (PROD Server C — log thật + DB thật).
> **Bản FE điều tra:** code cập nhật **2026-06-24 20:00**, build **LINAOI_IOS/4** (PROD `api.linaoi.com`), device `CC018E3F-...`.
> ⚠️ Doc này phản ánh **code FE MỚI NHẤT** (sau khi đã đổi luồng xóa sang `logout()` + WelcomeVC). Bug VẪN còn.

---

## 1. Triệu chứng
1. Profile → **Xóa tài khoản**.
2. App nhảy vào màn **Select Tutor** và **KẸT** — không bấm tiếp được.
3. **Thoát hẳn app rồi mở lại** → Splash → Home **bình thường** (recover).
4. Lặp lại reset → lại kẹt → lại phải force-quit.

---

## 2. Backend ĐÚNG — đã loại trừ (KHÔNG sửa BE)
| Kiểm tra (PROD) | Kết quả |
|---|---|
| `hard-delete` | ✅ `[hardDelete] user-row-deleted affected=1 … transaction-committed`, xóa đủ 31 bảng. |
| User đã xóa còn sót? | ✅ **0 row** users/profiles/surveys + **0 orphan** coin/eval/progress/roleplay/support. |
| `POST /auth/login/device` | ✅ Trả **201** khi được gọi (đường cold-start). |
| Split-backend (auth ≠ data)? | ❌ Không — 1 base URL `API_DATA_URL`. (`login/device` thấy ở DEV là **device/bản KHÁC** `34A5F89C`/`LINAOI_IOS/1`, không liên quan.) |

→ Backend không lỗi, không cần đổi. Toàn bộ nằm ở **luồng FE sau khi xóa**.

---

## 3. Root cause (code FE mới + PROD log)

### 3.1 Bằng chứng PROD log (25/06)
```
02:11:56  [hardDelete] user 0ab61d23 → user-row-deleted → transaction-committed   (XÓA OK)
02:11:58  GET /learn-pro/v1/characters?userId=    ← userId RỖNG !!!  (LINAOI_IOS/4)
          (KHÔNG có POST /auth/login/device nào sau 02:11:56)
```
Các `login/device` lúc 02:06/02:08/02:10 **là user tự thoát app + mở lại** (cold-start), KHÔNG phải re-login tự động. → **Re-login warm sau khi xóa KHÔNG bao giờ fire.**

### 3.2 Luồng xóa hiện tại (code mới)
```swift
// ProfileViewModel.swift — deleteAccount()  (~line 262)
InfoUserSurveyManager.shared.clearAllData()
Task {
    _ = try await AuthService.shared.hardDelete()
    await MainActor.run { self.router.route(to: .deleteAccount) }   // chỉ điều hướng
}

// ProfileRouter.swift — case .deleteAccount  (line ~106)
InfoUserSurveyManager.shared.clearAllData()
Task {
    await AuthService.shared.logout()        // Firebase signOut + SessionService.clear()
    await MainActor.run { context.push(to: WelcomeVC()) }
    // ❌ KHÔNG có signInHidden() — KHÔNG lập lại session ẩn danh mới
}
```

### 3.3 Vì sao KHÔNG có re-login (gốc rễ)
Kiến trúc auth (`AuthService.startListening`, line 52-73):
```swift
func startListening() {
    setuploginHidden()                                   // (A) chỉ chạy 1 LẦN lúc launch
    authHandle = Auth.auth().addStateDidChangeListener { _, user in
        if let user { ... loginSocialIfNeeded ... }
        else { self.notifyAuthStateChanged(with: nil) }  // (B) user==nil → CHỈ notify, KHÔNG signInHidden
    }
}
private func setuploginHidden() {
    if self.currentUser == nil { Task { try await self.signInHidden() ... } }
}
```
- `logout()` → `Auth.auth().signOut()` → Firebase `user == nil` → listener **(B)** chỉ `notifyAuthStateChanged(with: nil)`, **KHÔNG** gọi `signInHidden()`.
- `setuploginHidden()` **(A)** chỉ chạy **một lần lúc app launch**, không phản ứng lại khi user về nil giữa phiên.
- → Sau khi xóa: **không `signInHidden()` nào fire** → `SessionService` rỗng (userId/token đã `clear()`) → màn Tutor (WelcomeVC/onboarding) gọi `/characters?userId=` (rỗng) → **KẸT**.
- Force-quit → mở lại → `startListening` chạy lại → `setuploginHidden` → `currentUser==nil` → `signInHidden` → **recover → Home**. (Đúng triệu chứng "thoát app vào lại đi tiếp được".)

### 3.4 🔑 INCONSISTENCY chứng minh trong chính code
Luồng **"Reset Progress → Start Over"** xử lý ĐÚNG (có re-login):
```swift
// WelcomeRouter.swift — resetProgressViewDidTapStartOver → hardDelete()  (line 67-78)
_ = try await AuthService.shared.hardDelete()
_ = try await AuthService.shared.signInHidden()   // ✅ CÓ re-login
await MainActor.run { PreloadDataService.shared.loadAll() }
```
Nhưng luồng **"Xóa tài khoản từ Profile"** (`ProfileRouter .deleteAccount`) chỉ `logout()` mà **THIẾU `signInHidden()`** → đây chính là chỗ lệch.

### 3.5 Vì sao dừng đúng trang **Select Tutor** (lỗi phụ)
Survey resume bị **kẹp cứng vào trang Tutor**:
```swift
// SurveyViewModel.swift:29 + :72
let maxSavedPageIndex = AllCaseSurvey.allCases.firstIndex(of: .selectTutor) ?? 0
let restoredPage = min(max(surveyStep,0), min(maxSavedPageIndex, totalPages-1))  // = min(surveyStep, tutorIndex)
```
+ `clearAllData()` chỉ xóa Realm entry `survey_progress_<userId>`, **bỏ sót** entry mặc định `survey_progress` (InfoUserSurveyManager:144-146); `restoreProgress` fallback nạp lại entry này khi userId rỗng (InfoUserSurveyManager:725-728) → khôi phục câu trả lời + tutor cũ → clamp về trang Tutor.

---

## 4. Cách sửa (FE)

### Sửa CHÍNH (bắt buộc) — thêm lại re-login vào luồng xóa, ĐỒNG BỘ với "Start Over"
Trong `ProfileRouter` case `.deleteAccount`, sau `logout()` phải **`await signInHidden()` THÀNH CÔNG rồi mới điều hướng** (mirror đúng `WelcomeRouter.hardDelete()`):
```swift
case .deleteAccount:
    InfoUserSurveyManager.shared.clearAllData()
    Task {
        await AuthService.shared.logout()
        do {
            _ = try await AuthService.shared.signInHidden()   // ✅ THÊM: lập session mới + AWAIT
            await MainActor.run { context.push(to: WelcomeVC()) }   // điều hướng SAU khi có userId
        } catch {
            // báo lỗi/retry — KHÔNG bỏ user ở màn rỗng session
        }
    }
```
**Lựa chọn thay thế** (robust hơn, nếu muốn mọi `logout` đều tự re-login): trong listener `addStateDidChangeListener`, nhánh `else { user == nil }` gọi `setuploginHidden()` (có gate để không đụng luồng đăng-xuất-có-chủ-đích). Khuyến nghị làm cách trên trước (tối thiểu, đúng target).

### Sửa kèm
- **Guard userId rỗng:** `fetchTutors()`/mọi call user-scoped không được gọi khi `SessionService.getUserId()` rỗng → tránh `GET /characters?userId=` "ma" + màn render lỗi.
- **Đừng điều hướng vào màn cần userId khi session rỗng** (Survey/Tutor/Home).

### Sửa phụ (để bắt đầu từ trang 1, không clamp về Tutor)
- `clearAllData()`: xóa **TẤT CẢ** `SurveyProgressObject` Realm (cả entry mặc định `survey_progress`) + reset đủ `surveyStep=0`, `didPassSurvey=false`, `didPassOnboard=false`, `didExitDemoLearning=false`.
- `restoreProgress`: user mới/userId rỗng → KHÔNG fallback entry mặc định `survey_progress`.

---

## 5. File / dòng (FE)
| File | Dòng | Vai trò |
|---|---|---|
| `Presentation/Scenes/Profile/ProfileRouter.swift` | ~106 (`case .deleteAccount`) | **THIẾU `signInHidden()`** — sửa chính |
| `Presentation/Scenes/Welcome/WelcomeRouter.swift` | 67-78 (`hardDelete()`) | Mẫu ĐÚNG để copy (có re-login) |
| `Models/Managers/AuthService.swift` | 52-93 (`startListening`/`setuploginHidden`/listener), 113-172 (`signInHidden`), 292-302 (`logout`) | Kiến trúc auth — re-login chỉ chạy 1 lần lúc launch |
| `Presentation/Scenes/Profile/ProfileViewModel.swift` | ~262 (`deleteAccount`) | Đã bỏ warm `signHidden`, chuyển sang route |
| `Presentation/Scenes/Survey/SurveyViewModel.swift` | 29, 72, 77 | clamp resume về Tutor (lỗi phụ) |
| `Models/Managers/InfoUserSurveyManager.swift` | 114-153, 720-808 | `clearAllData`/`restoreProgress` fallback entry mặc định (lỗi phụ) |

---

## 6. Verify sau khi FE sửa
1. Profile → Xóa tài khoản → app KHÔNG kẹt, **không cần force-quit**.
2. Soi PROD/DEV backend log: sau `hardDelete` phải có **`POST /auth/login/device → 201` NGAY** + **KHÔNG** còn `GET /characters?userId=` rỗng.
3. Reset **liên tiếp nhiều lần** không thoát app vẫn đi tiếp được.
4. (Regression) đăng nhập/đăng xuất bình thường + luồng "Reset Progress → Start Over" không vỡ.

---

## 7. Ghi chú
- Cùng họ `docs/FE_BUG_release_build_blank_tutor_jailbreak.md` (màn Tutor trống) — đều quanh Select Tutor + session/state chưa sẵn sàng.
- Backend hard-delete đầy đủ (CLAUDE.md §6 2026-06-17). KHÔNG cần đổi BE.
