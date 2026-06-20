# FE Handoff — Lịch sử Xu hiện sai năm (2026 → 2569, lịch Phật)

**Ngày:** 2026-06-19
**Phạm vi:** iOS FE thuần. Backend KHÔNG liên quan (trả `createdAt` ISO thô, đúng).
**User test:** 000ff358 — màn "Xu - Hệ thống phần thưởng" hiện `19/06/2569 13:48` (đúng phải `19/06/2026 13:48`).

---

## 1. Nguyên nhân

`2569 = 2026 + 543` = **năm theo lịch Phật giáo (Buddhist Era)**. Backend trả `createdAt` chuẩn ISO (vd `2026-06-19T13:48:...Z`); FE format bằng `DateFormatter` **không ghim calendar/locale**, nên khi máy người dùng đặt vùng/lịch Phật (Thai Buddhist calendar) thì `yyyy` ra 2569.

Vị trí: [`CoinSubscriptionViewModel.swift:124`](../../Learpro_product_mobile_V2/FE_mobile_IOS_Linaoi/LINAOI_IOS/Presentation/Scenes/Profile/CoinSubscription/CoinSubscriptionViewModel.swift#L124) — hàm `formatDate(_:)` tạo `let displayFormatter = DateFormatter()` (HAI lần) với `dateFormat = "dd/MM/yyyy HH:mm"` nhưng **không set `.calendar` và `.locale`** → kế thừa lịch/locale của thiết bị.

---

## 2. Fix FE (ghim lịch Gregorian + locale cố định)

Trong `formatDate(_:)`, MỖI `displayFormatter` thêm 2 dòng (hoặc dùng 1 formatter dùng chung):

```swift
let displayFormatter = DateFormatter()
displayFormatter.calendar = Calendar(identifier: .gregorian)   // KHÔNG theo lịch Phật của máy
displayFormatter.locale = Locale(identifier: "en_US_POSIX")    // số năm ổn định, không bị địa phương hoá
displayFormatter.dateFormat = "dd/MM/yyyy HH:mm"
// (tuỳ chọn) displayFormatter.timeZone = .current  // giữ giờ local người dùng
return displayFormatter.string(from: date)
```

> `en_US_POSIX` + `Calendar(identifier: .gregorian)` ép năm dương lịch bất kể cài đặt vùng/lịch của thiết bị → luôn ra `2026`. Giữ `dateFormat` y nguyên (shape hiển thị không đổi).

---

## 3. Rà soát toàn app (cùng lớp lỗi)

Mọi `DateFormatter` hiển thị **năm (`yyyy`/`yy`)** mà không ghim calendar/locale đều dính lỗi tương tự khi máy đặt lịch Phật/khác. Nên grep `DateFormatter()` toàn project và ghim Gregorian + `en_US_POSIX` cho các formatter HIỂN THỊ (vd `MainTabBarController.dailyRewardDateFormatter`, streak, lịch sử khác). Khuyến nghị tạo **1 helper dùng chung**:

```swift
extension DateFormatter {
    static func appDisplay(_ format: String) -> DateFormatter {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = format
        return f
    }
}
```

---

## 4. Verify
Đặt máy test sang vùng dùng lịch Phật (Settings → General → Language & Region → Calendar: Buddhist) → mở "Xu - Hệ thống phần thưởng" → ngày phải hiện `dd/MM/2026` (không phải 2569).
