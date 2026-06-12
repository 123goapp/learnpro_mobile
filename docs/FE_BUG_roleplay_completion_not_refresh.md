# FE BUG — RolePlay (bottombar): màn quản lý không cập nhật trạng thái + tiêu đề đổi sang tên category

## Triệu chứng (user 2026-06-12, test user BearHop 345e42c3)
- **(A) Status không update:** Hoàn thành ĐỦ 3 task 1 chủ đề (vd "Talking about Family" = roleplay 1109) →
  kết thúc → màn Kết quả → về **màn quản lý RolePlay** → tile vẫn 0% / task chưa Done. Thoát hẳn app vào lại mới đúng.
- **(B) Tiêu đề đổi sang tên category:** Vào 1 chủ đề, agent nói 1 câu, thoát ngay (CHƯA xong task) → tile đổi tên
  thành TÊN CATEGORY ("Meet & Greet"→"Survival English", "Talk Family"→"Daily Life"...). Thoát app vào lại thì đúng.

## Backend ĐÚNG 100% — ĐÃ VERIFY KỸ (KHÔNG sửa BE thêm)
Verify bằng mint JWT BearHop gọi thẳng endpoint (DEV):
- `GET /roleplay-livekit?userId=<id>` (màn quản lý, `getAllDataRoleplay`) → roleplay 1109 = `completionStatus:true,
  completionPercentage:100, tasks done:[1,2,3]` ✅ (1104 cũng 100%). Completion đọc realtime + high-water-mark.
  ⚠️ Endpoint đọc `userId` từ **query param** (không phải JWT) — FE PHẢI truyền `userId` (hiện đang truyền đúng).
- `GET /chat-roleplay-livekit/history?userId=<id>&lessonId=1109` (màn Detail + LearnPath Tab 3) → `data[0]` = row
  hoàn thành `cs:true, 100%, tasks:[1,2,3]` ✅ (đã fix high-water-mark + deploy DEV 2026-06-12).

⇒ Mỗi lần FE GỌI LẠI API là nhận đúng 100%. "Thoát app vào lại thì đúng" = app restart ⇒ full fetch. Bug là FE
KHÔNG gọi lại sau session.

## Cơ chế FE (vì sao A và B khác nhau)
Màn quản lý giữ list trong state cache `RoleplayService.shared.categories`. Chỉ cập nhật qua 2 đường:
1. `fetchRoleplayLiveKit()` (full reload từ `getAllDataRoleplay`) — gọi từ `RoleplayViewModel.loadData()`, **chỉ chạy
   LẦN ĐẦU** (guard `isfirstLoad`).
2. `RoleplayService.updateScenario()` (in-place) — gọi từ `RoleplayDetailViewModel:280` khi đi QUA màn Detail rồi
   `fetchRoleplayHistoryTask`.

| Tình huống | Đường chạy | Hệ quả |
|---|---|---|
| Kết thúc → Result → Quản lý (A) | KHÔNG qua Detail → KHÔNG đường nào chạy | status STALE, title giữ đúng |
| Vào → nói 1 câu → thoát ngay (B) | qua Detail → `updateScenario` chạy | title ĐỔI sang category (bug `:336`) |

## 3 FIX (đều FE)

### FIX 1 — Màn quản lý refetch sau session (giải quyết A) — QUAN TRỌNG NHẤT
`RoleplayViewModel.swift:110-114`:
```swift
case .viewWillAppear:
    Event.screen_roleplay_list.log()
    loadData()        // bỏ guard `if !isfirstLoad` → LUÔN refetch khi vào màn
```
(Hoặc/bổ sung: `RoleplayLiveResultRouter.swift:35` `case .close: backToMain()` → phát `NotificationCenter`
`.roleplayDidComplete` để `RoleplayViewController` gọi `loadData()` ngay khi đóng Result.)
Backend `getAllDataRoleplay` đã trả đúng 100% → chỉ cần FE gọi lại.

### FIX 2 — Tiêu đề (giải quyết B)
`RoleplayService.swift:336` trong `updateScenario(updatedDetail:)`:
```swift
nameShort: old.nameShort,   // KHÔNG dùng category.title
```

### FIX 3 — completion in-place không tụt (high-water-mark phía FE)
`RoleplayService.swift:340` (cùng hàm):
```swift
completionPercent: max(old.completionPercent, percent),
```
+ đảm bảo `fetchRoleplayHistoryTask` lấy đúng row (BE đã sửa `getHistory` để `data.first` = row hoàn thành).

## Verify sau khi fix
1. Hoàn thành 1 RolePlay → đóng Result → màn quản lý hiện 100% + task Done + tiêu đề đúng, **không cần thoát app**.
2. Vào→nói 1 câu→thoát: tiêu đề GIỮ NGUYÊN short name (không về tên category).
3. Lặp nhiều category (Daily Life, Workplace Basics…).
