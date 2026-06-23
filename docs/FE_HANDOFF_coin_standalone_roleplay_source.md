# Handoff FE — Coin source RolePlay bottom-bar/My RolePlay (distinct với LearnPath)

> 2026-06-23. BE tách coin "hoàn thành RolePlay **bottom-bar / My RolePlay** (standalone)" thành source
> RIÊNG, tên RÕ để phân biệt với RolePlay trong LearnPath Tab3. FE cần update 2 chỗ.

## BE đã làm
- Source mới (DB enum `coin_tx_source_enum`): **`standalone_roleplay_completed`** (+30), distinct với
  `complete_lesson_roleplay` (RolePlay LearnPath Tab3, +10).
- Grant bottom-bar/My RolePlay (typeLearning != LEARNING) ghi source `standalone_roleplay_completed`.
- reward-status lọc ĐÚNG theo source (không match nhập nhằng) → FE phải query đúng source mới.
- LearnPath Tab1 (Learn) / Tab3 (LearnPath roleplay): grant-on-demand đã fix lỗi "nhận coin" — **KHÔNG cần FE đổi gì**.

## FE cần update (2 file)

### 1. `CoinSourceType.swift` — đổi source string của `.roleplayCompleted`
Hiện FE đang dùng `"roleplay_completed"`; BE dùng `"standalone_roleplay_completed"`. Đổi:

```swift
// init?(source:)
case "standalone_roleplay_completed":   // ⬅️ was "roleplay_completed"
    self = .roleplayCompleted

// var source
case .roleplayCompleted:
    return "standalone_roleplay_completed"   // ⬅️ was "roleplay_completed"
```
(Khuyến nghị: chấp nhận CẢ `"roleplay_completed"` LẪN `"standalone_roleplay_completed"` trong `init?(source:)`
để không vỡ History nếu còn row cũ — nhưng `.source` trả về phải là `"standalone_roleplay_completed"`.)

### 2. `RoleplayLiveViewModel.swift` (~dòng 1756) — claim coin bottom-bar dùng đúng source
Màn RolePlay live (bottom-bar) đang gọi `receive(source: .completeLessonRoleplay)` — đó là source
**LearnPath**, KHÔNG đúng cho bottom-bar. Đổi sang `.roleplayCompleted`:

```swift
CoinService.shared.receive(
    source: .roleplayCompleted,   // ⬅️ was .completeLessonRoleplay (bottom-bar = standalone, KHÔNG phải LearnPath)
    amount: 30,
    lessonId: <roleplayId>,
    ...
)
```
→ reward-status sẽ query `source=standalone_roleplay_completed` + tìm thấy grant → hết báo lỗi; Coin History
hiện nhãn "RolePlay" riêng (`.roleplayCompleted`), phân biệt rõ với LearnPath.

> ⚠️ LearnPath Tab3 roleplay (`LessonDetailViewModel` ~3834) GIỮ NGUYÊN `.completeLessonRoleplay` — đó là
> RolePlay trong LearnPath (+10), khác bottom-bar.

## Trạng thái
- ⚠️ **TRƯỚC khi FE update mục 2:** bottom-bar reward-status sẽ báo lỗi (FE query `complete_lesson_roleplay`
  nhưng BE grant `standalone_roleplay_completed` → lọc source không khớp). Sau khi FE đổi sang `.roleplayCompleted` → OK.
- ✅ Tab1 Learn / Tab3 LearnPath roleplay: đã hết lỗi nhờ grant-on-demand (BE), không phụ thuộc FE.
