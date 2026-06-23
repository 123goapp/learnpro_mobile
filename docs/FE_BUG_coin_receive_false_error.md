# FE BUG — Màn "nhận coin" báo "lỗi hệ thống" dù coin ĐÃ được cộng đúng

**Ngày:** 2026-06-22
**Phạm vi:** FE iOS (Swift) — **BE-impact = 0** (coin grant phía BE đã đúng & tin cậy).
**File chính:** `LINAOI_IOS/Models/Managers/CoinService.swift`

## Triệu chứng
Cứ hoàn thành **Tab 1 (LearnPath)**, **Speak**, **RolePlay**, **All-tabs**, hoặc đạt mốc điểm
→ màn nhận coin "thi thoảng" (thực tế là gần như mọi lần) bung popup **`UnderstandErrorView`**
("lỗi hệ thống"). Nhưng coin VẪN được cộng vào ví.

## Đã verify (DB, 24h)
Coin completion grant **fire bình thường**: `complete_lesson_speak` ×4, `complete_lesson_roleplay`
×4, `complete_all_tabs` ×1, `complete_lesson_learn` ×1 — tất cả có `coin_transactions` thật.
→ **Coin được cộng đúng. Lỗi KHÔNG phải do thiếu grant.**

## Root cause (THUẦN FE — logic verify sai cơ chế)
`CoinService.pollForCoin` (sau khi `receive()` show gift) poll `getCoins` tối đa 3 lần và chỉ
coi là thành công khi `hasNewTransaction(...)` tìm thấy 1 giao dịch:
- `tx.source == source.source` **và** `tx.type == source.type`
- **và `tx.id` CHƯA có trong `previousData`** (tức "mới kể từ lúc gọi `receive()`").

`previousData` được chụp **bên trong `receive()`** = `SessionService.getCoinData()` tại thời điểm đó.

**Vấn đề:** BE cộng coin ở **choke-point xảy ra TRƯỚC khi `receive()` được gọi**. Ví dụ luồng
completion (`LessonCompleteResultViewModel.processAction(.didTapNextLesson)`):
1. Màn Result load → FE gọi result endpoint (vd `getOverallResultStream`) → **BE grant
   `complete_all_tabs` (tạo tx mới) NGAY tại đây**.
2. Coin data được refresh → tx mới lọt vào `SessionService.coinData`.
3. User bấm "Next Lesson" → `receive()` chụp `previousData` = coin data **ĐÃ gồm tx vừa grant**.
4. Poll `getCoins` → tx đó có trong data nhưng **id đã nằm trong `previousData`** → KHÔNG "mới"
   → `hasNewTransaction = false` → hết 3 lần → **`UnderstandErrorView`**.

→ Verify "transaction MỚI kể từ `receive()`" về bản chất là **race** với grant phía server (grant
xảy ra trước snapshot). Coin grant là **server-authoritative + idempotent + tin cậy** → không cần
verify kiểu này; verify chỉ đẻ ra false error.

## ✅ FE PHẢI LÀM GÌ

### Cách 1 (KHUYẾN NGHỊ — đơn giản, robust nhất)
Bỏ điều kiện "phải có transaction MỚI". Coi `getCoins` trả về thành công là đủ → claim success;
chỉ báo lỗi khi `getCoins` **throw** (mạng/server) cả 3 lần.

`CoinService.swift` → `pollForCoin`, sửa điều kiện success (khoảng dòng 92-93):
```swift
// TRƯỚC:
if let data = response.data,
   self.hasNewTransaction(in: data, source: source, after: requestTime, compared: previousData) {

// SAU:
if let data = response.data {
```
- Giữ nguyên phần `setClaimState()` + cập nhật `SessionService.setCoinData/Balance` (vẫn refresh
  số dư hiển thị từ `getCoins`).
- Nhánh `catch` (getCoins throw) giữ nguyên → vẫn retry; hết 3 lần throw thật mới `UnderstandErrorView`.
- Có thể xoá luôn hàm `hasNewTransaction` (không còn dùng) hoặc để `return true`.

→ Sửa 1 chỗ này **hết lỗi cho MỌI gift**: Tab1/Speak/RolePlay/All-tabs/Milestone.

### Cách 2 (nếu BẮT BUỘC muốn verify thật — phức tạp hơn, KHÔNG khuyến nghị)
Chụp baseline coin (`previousData`) **TRƯỚC** hành động kích hoạt grant (trước khi gọi result
endpoint/`getOverallResultStream`), KHÔNG phải bên trong `receive()`. Khi đó tx grant mới thật sự
"mới" so với baseline. → Phải đưa việc chụp baseline lên sớm trong luồng từng màn (nhiều điểm,
vẫn còn rủi ro timing với grant ở `/learning` Home).

## Liên quan: milestone "đạt 90 điểm tổng" (BE đang sửa riêng)
`LearningViewModel.loadCoinHistoryForPronMilestone` check source `"pronunciation_milestone_80"` và
`receive(.pronunciationMilestone)` (source `"pronunciation_milestone_80"`, threshold total ≥ 90,
reward 20) — **FE đã đúng**. BE sẽ grant đúng source `pronunciation_milestone_80` @ total≥90 +20
(sửa nội bộ BE). FE **không cần đổi** phần milestone; chỉ cần áp **Cách 1** ở trên là gift milestone
cũng hết lỗi.

## Lưu ý phụ (source FE map nhưng BE không grant — dọn sau nếu cần)
`CoinSourceType` có `.streak` ("streak") và `.roleplayCompleted` ("roleplay_completed") nhưng BE
enum không có 2 source này. Nếu có chỗ `receive()` dùng 2 source đó, verify cũ sẽ luôn fail — Cách 1
cũng xử lý luôn (không còn phụ thuộc source khớp để báo success).
