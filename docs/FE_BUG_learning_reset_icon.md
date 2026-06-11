# FE handoff — Bug: Learning reset xong icon vẫn "Hoàn thành" (phải là "Đang học lại")

**Ngày:** 2026-06-11
**Tính năng:** LearnPath → Home → danh sách lesson trong Unit
**File FE liên quan:** `LearningViewModel.mapUnitsToUIModel`

---

## 1. Hiện tượng

User vào 1 lesson đã hoàn thành (icon ✓) → bấm **Reset** → quay ra Home.
- **Mong đợi:** icon lesson đó chuyển sang trạng thái "đang học lại" (in-progress).
- **Thực tế:** icon vẫn hiển thị ✓ "Hoàn thành".

## 2. Vì sao backend KHÔNG tự sửa được (đã xác minh)

FE hiện suy ra **cả icon LẪN khoá/mở** chỉ từ MỘT field `completionPercentage`:

```
completionPercentage >= 100  → .completed (✓)
isCurrent                    → .current
> 0                          → .inProgress
else                         → .locked
currentIndex = lesson in-progress cuối (0<pct<100), else lesson pct==0 đầu tiên
```

Backend đang **cố ý** ép `completionPercentage = 100` cho lesson *đã-từng-hoàn-thành*
ngay cả sau khi reset (giá trị thật = 0). Đây là **fix Bug #99** (sticky-unlock):
nếu trả 0% thật, lesson reset trở thành "lesson 0% đầu tiên" → chiếm slot `.current`
→ **khoá lại** lesson kế tiếp mà user đã mở khoá. (Có regression test khoá hành vi này:
`learning.service.sticky-unlock.spec.ts`.)

→ Một field `completionPercentage` KHÔNG THỂ vừa cho icon "học lại" (cần 0% thật)
vừa giữ unlock (cần 100 sticky). **Bắt buộc tách 2 mối quan tâm ở FE.**

## 3. Backend đã thay đổi gì (additive, FE-impact=0 cho tới khi FE đọc)

Mỗi lesson trong response Home giờ có thêm field:

| Field | Ý nghĩa | Dùng cho |
|---|---|---|
| `completionPercentage` | **GIỮ NGUYÊN** — sticky (=100 nếu đã từng hoàn thành, kể cả sau reset) | **unlock** (không đổi) |
| `everCompleted` *(mới)* | `bool` sticky high-water-mark — true nếu lesson đã từng đạt 100% | (tuỳ chọn, tương đương ý nghĩa unlock) |
| `learningCompletionPercentage` | % THẬT của tab Learning (reset → 0) | tính icon |
| `speakCompletionPercentage` | % THẬT của tab Speak | tính icon |
| `roleplayCompletionPercentage` | % THẬT của tab RolePlay | tính icon |

3 sub-field `*CompletionPercentage` **đã có sẵn từ trước** và LUÔN là giá trị THẬT
(reset → 0). Đây là nguồn để vẽ icon đúng.

## 4. FE cần đổi (1 chỗ duy nhất — `mapUnitsToUIModel`)

Tách **icon** (dùng % thật) khỏi **unlock** (giữ logic cũ theo `completionPercentage`):

```swift
// % THẬT để vẽ icon — KHÔNG dùng completionPercentage (đang sticky cho unlock)
let realPct = Int(round(Double(
    lesson.learningCompletionPercentage +
    lesson.speakCompletionPercentage +
    lesson.roleplayCompletionPercentage) / 3.0))

// ICON: theo realPct
//   realPct >= 100 → .completed
//   realPct  > 0   → .inProgress
//   (reset → realPct == 0 → KHÔNG còn .completed)

// UNLOCK / currentIndex: GIỮ NGUYÊN logic cũ theo completionPercentage (sticky)
//   → lesson đã từng hoàn thành (completionPercentage==100 hoặc everCompleted==true)
//     vẫn được coi là "đã mở khoá", KHÔNG bị tính là lesson 0% đầu tiên.
```

Gợi ý quy tắc trạng thái sau khi tách:

| Điều kiện | State |
|---|---|
| `realPct >= 100` | `.completed` ✓ |
| `everCompleted && realPct < 100` | `.inProgress` (đã học xong rồi reset → đang học lại) |
| `isCurrent` (theo unlock cũ) | `.current` |
| `realPct > 0` | `.inProgress` |
| còn lại | `.locked` |

`currentIndex` nên bỏ qua lesson `everCompleted==true` khi tìm "lesson chưa bắt đầu đầu tiên".

## 5. Kiểm thử sau khi FE đổi

1. Lesson đã ✓ → Reset → Home: icon = **đang học lại** (không còn ✓). ✅
2. Lesson kế tiếp (đã mở khoá trước đó) **vẫn mở khoá** sau bước 1. ✅ (không regress #99)
3. Lesson chưa từng học vẫn `.locked` đúng thứ tự. ✅

## 6. Trạng thái backend

- Field `everCompleted` đã thêm vào response (additive). Build xanh, test xanh.
- **CHƯA deploy DEV / CHƯA commit** — chờ xác nhận hướng tiếp cận + lịch phối hợp FE.
- Không có thay đổi phá vỡ: FE cũ chưa đọc `everCompleted` vẫn chạy y như hiện tại.
