# FE Handoff — LearnPath lesson trễ "Done" trên Home (2-5 phút) + không next được lesson kế

**Ngày:** 2026-06-19
**Phạm vi:** iOS FE (`LINAOI_IOS`). BE/Agent đã có fix riêng (xem §"Phía Backend/Agent").
**Mức độ:** UX — dữ liệu KHÔNG sai, chỉ hiển thị trễ.

---

## 1. Triệu chứng (user test DEV, user `000ff358`)

Hoàn thành đủ một LearnPath lesson nhưng:
- Ngoài màn **Home** lesson **không chuyển "Done"** ngay.
- **Không next được lesson kế** (nó vẫn bị khoá).
- Quay về Home, chuyển qua lại nhiều màn — **2-5 phút sau mới TỰ chuyển Done**.

---

## 2. Bối cảnh kỹ thuật (đã verify bằng DB + log)

Một LearnPath lesson chỉ **"Done" khi CẢ BA tab đạt 100%**:
`completionStatus = (Learning% + Speak% + RolePlay%) / 3 >= 100`. Tab **cuối** thường là **RolePlay**.

FE map state ở `LearningViewModel.mapUnitsToUIModel` (`Presentation/Scenes/Learning/LearningViewModel.swift:651`):

```swift
if completionStatus && percentage >= 100 && isEverCompleted {
    state = .completed
}
```

→ Badge "Done" **và** unlock lesson kế (`currentIndex` = lesson đầu tiên có `everCompleted == false`, `:638`) đều phụ thuộc **`everCompleted`** — một cờ sticky do **backend** set, chỉ flip khi backend recompute thấy lesson đạt 100%.

Dữ liệu thật user `000ff358` (lesson 1 & 2): cờ `everCompleted` trong DB flip **~30 giây** sau khi tab RolePlay xong → **backend đúng & kịp**. Nhưng FE thấy Done trễ 2-5 phút vì **response Home `GET /learning` bị cache 5 phút** (`cache:learning:list:*`, TTL 300s), và sau khi tab RolePlay xong cache đó **không được xoá kịp** → FE (dù có refetch khi quay về Home) vẫn nhận snapshot not-Done cho tới khi hết TTL.

---

## 3. Phía Backend/Agent (đã làm — chưa deploy)

`agent-roleplay` giờ **tự xoá cache Home (`cache:learning:list:*`) ngay khi hoàn thành** (mirror `agent-learnpath` vốn đã làm điều này cho tab Learning). Đây là fix **chính** cho case "quay về Home vẫn stale 2-5 phút": sau khi tab RolePlay (tab cuối) xong, cache Home bị xoá → lần FE refetch kế (khi quay về Home / `viewWillAppear`) trả **fresh = Done ngay**.

→ **Sau khi deploy agent fix, phần lớn case sẽ tự khỏi** vì FE đã refetch khi quay về Home (`viewWillAppear` khi `hasAppeared == true` → `loadData()` → `loadUnits()`).

---

## 4. Phần FE cần làm (bổ trợ — để Done hiện TỨC THÌ, không phụ thuộc điều hướng)

Vấn đề còn lại thuần FE: màn Home **chỉ refetch khi `viewWillAppear`** (lúc user **quay lại** Home). Nếu user **đứng yên trên Home** (không rời đi rồi quay lại) thì list không tự cập nhật. Khi nhận `lesson.completed`, FE **không** báo cho màn Home refresh.

Các điểm liên quan:
- `LessonDetailViewModel.swift:4327` `liveKitDidReceiveLessonCompleted(...)` → `lessonCompleted.send(...)` (`:4331`) — completion flow chạy **trong** màn LessonDetail.
- `LearningViewModel.swift:111` `case .viewWillAppear:` — chỉ `loadData()` khi `hasAppeared` (tức lần quay LẠI).
- `LearningViewModel.swift:266` `loadData()` → `loadUnits()` (`:590`) → `GET /learning` (`.getUnits`) → `DataService.shared.setUnitInfo(...)`.

### Patch đề xuất — cross-screen signal khi lesson hoàn thành

**(a) Định nghĩa Notification name** (ví dụ `Domain/.../Notification+Names.swift`):

```swift
extension Notification.Name {
    static let learningProgressDidChange = Notification.Name("learningProgressDidChange")
}
```

**(b) Trong `LessonDetailViewModel`** — phát signal SAU khi completion-flow xử lý `lesson.completed`
(đặt cạnh `lessonCompleted.send(...)` ở `liveKitDidReceiveLessonCompleted`, và sau cả flow "chờ AI nói xong" nếu có):

```swift
NotificationCenter.default.post(name: .learningProgressDidChange, object: nil)
```

**(c) Trong `LearningViewModel`** (init / nơi set up Combine) — nghe signal và **refetch list**:

```swift
NotificationCenter.default.publisher(for: .learningProgressDidChange)
    .receive(on: DispatchQueue.main)
    .sink { [weak self] _ in
        guard let self else { return }
        self.isInitialLoad = false
        self.loadUnits(isInitialLoad: false)   // GET /learning → cập nhật DataService → re-render
    }
    .store(in: &cancellables)
```

→ Khi tab RolePlay (tab cuối) bắn `lesson.completed`, cache Home đã được agent xoá (xảy ra TRƯỚC khi emit `lesson.completed`), nên `loadUnits()` này nhận **fresh = Done** → Home cập nhật + lesson kế unlock **tức thì**, không cần user tự rời đi rồi quay lại.

> ⚠️ KHÔNG bỏ logic `viewWillAppear` hiện có — giữ nó làm lớp refetch nền. Signal chỉ THÊM đường cập nhật chủ động.

---

## 4bis. (QUAN TRỌNG — case "ẩn app rồi mở lại") Refetch Home khi app trở lại foreground

**Triệu chứng user (2026-06-21):** hoàn thành đủ 3 tab → Home chưa Done → **ẩn app (background) → chờ rất lâu (>5 phút) → mở lại app → Home VẪN không Done.**

**Nguyên nhân (thuần FE, đã verify code):** Home **chỉ** refetch ở 2 chỗ:
- `LearningViewController.viewWillAppear` → `LearningViewModel.swift:111` (chỉ chạy khi **điều hướng** vào lại màn, `hasAppeared == true`).
- *(KHÔNG có chỗ nào khác.)*

→ **Ẩn/mở lại app KHÔNG gọi `viewWillAppear`** (Home VC vẫn là màn trên cùng, không có navigation) → **không refetch** → Home giữ snapshot cũ trong bộ nhớ **vô thời hạn**. Cache backend hết TTL cũng vô nghĩa vì FE **không hề gọi lại API**.

> ⚠️ **`home_pull_to_refresh` (`LearningViewController.swift:282`) CHỈ `log()` analytics — KHÔNG refetch.** Kéo-xuống không làm mới Home. (Nếu muốn pull-to-refresh thật → wire thêm `loadUnits()` vào `UIRefreshControl`.)

**Cách user thấy Done hiện tại (workaround):** điều hướng rời Home rồi quay lại (vd mở Profile → back Home, hoặc mở 1 lesson → back). KHÔNG phải ẩn/mở app.

### Patch đề xuất — refetch khi app active trở lại

`SceneDelegate.sceneDidBecomeActive` (`Application/AppDelegate/SceneDelegate.swift:35`) đang để trống/`// TODO`. Cho `LearningViewModel` nghe `UIApplication.didBecomeActiveNotification` và refetch khi Home đã từng hiển thị:

```swift
// LearningViewModel — init / nơi set up Combine
NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)
    .receive(on: DispatchQueue.main)
    .sink { [weak self] _ in
        guard let self, self.hasAppeared else { return }   // chỉ khi Home đã load
        self.isInitialLoad = false
        self.loadUnits(isInitialLoad: false)                // GET /learning → fresh = Done
    }
    .store(in: &cancellables)
```

→ Mỗi lần mở lại app, nếu đang ở Home (hoặc quay về Home), list được refetch → backend trả **fresh = Done** (cache lúc này đã sạch nhờ agent invalidate + delayed re-invalidate). Bù đúng case "ẩn app rồi mở lại".

> Kết hợp 3 lớp: `viewWillAppear` (điều hướng) + `learningProgressDidChange` (lesson.completed, §4) + `didBecomeActive` (foreground, §4bis) → Home luôn cập nhật Done kịp thời mọi đường vào.

---

## 5. Verify sau khi áp (cả 2 phía)

1. Hoàn thành đủ 3 tab 1 lesson (tab cuối RolePlay) → **đứng yên trên Home** → trong vài giây Home chuyển **Done** + lesson kế **unlock** (không chờ 2-5 phút, không cần rời màn).
2. Hoàn thành xong → vào thẳng lesson kế: vẫn next được (không bị khoá).
3. Hoàn thành chỉ tab Learning (chưa Speak/RolePlay) → lesson **chưa** Done (đúng — cần đủ 3 tab).

---

## 6. Tóm tắt

| Lớp | Nguyên nhân | Fix |
|---|---|---|
| **Agent (chính)** | `agent-roleplay` ghi `completionStatus` thẳng vào DB, không xoá cache Home `cache:learning:list:*` (TTL 5') | Thêm `invalidate_learning_cache(user_id)` trong `persist()` khi `all_tasks_completed` (mirror `agent-learnpath`) |
| **FE (bổ trợ)** | Home chỉ refetch lúc `viewWillAppear`; không refresh khi nhận `lesson.completed` | Post `Notification.learningProgressDidChange` khi lesson xong → `LearningViewModel` nghe → `loadUnits()` |
