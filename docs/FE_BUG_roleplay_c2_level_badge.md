# FE BUG — RolePlay C2 hiển thị badge "A1" (sai level)

**Ngày:** 2026-06-22
**Phạm vi:** FE iOS (Swift) — **BE-impact = 0** (dữ liệu backend ĐÚNG, không cần đổi).

## Triệu chứng
Các roleplay **C2** (vd `C2-RE-G4-07` "Funding Body High-Stakes Defense", `C2-RE-G2-05`
"Hosting an Intellectual Debate Group") hiển thị badge **"A1"** trên màn RolePlay (list +
intro/detail). A1–C1 hiển thị ĐÚNG; **chỉ C2 sai**.

## Root cause (THUẦN FE)
Backend gửi `roleplay.levelId` = **CEFR ordinal 1–6** (entity `Level` enum: A1=1 … **C2=6**).
Verify DB: C2 roleplays có `levelId = 6` → **đúng**.

FE resolve badge bằng enum **`SurveyLevelTypes`** (vốn là enum của màn Survey) tại:
- `LINAOI_IOS/Models/Managers/RoleplayService.swift:42` (list — default `"A1"`)
- `RoleplayService.swift:130` (default `""`)
- `RoleplayService.swift:188` (default `""`)
- `LINAOI_IOS/Presentation/Scenes/Roleplay/CreateMyRolePlay/CreateMyRolePlayViewModel.swift:106`

```swift
let levelBadge = SurveyLevelTypes.allCases
    .first(where: { $0.level == roleplay.levelId })?.cefrTitle ?? "A1"
```

`SurveyLevelTypes` (`.../Survey/Models/SurveyLevelTypes.swift`) **chỉ có 5 case**:
`beginner(1=A1)`, `elementary(2=A2)`, `intermediate(3=B1)`, `upperIntermediate(4=B2)`,
`advanced(5=C1)` — **KHÔNG có case C2 (level 6)**.

→ Với `levelId = 6`, `.first(where: { $0.level == 6 })` trả **nil** → rơi về default `"A1"`.
A2–C1 (level 2–5) có case nên đúng; **chỉ C2 (level 6) rớt về A1**.

## Fix khuyến nghị (sạch nhất — KHÔNG đụng màn Survey)
FE đã có sẵn enum ĐÚNG đủ A1–C2: **`LanguageLevel`**
(`LINAOI_IOS/Domain/Entities/Models/Score/LanguageLevel.swift` — `case c2 = 6`, `title → "C2"`).

Đổi 4 chỗ trên sang dùng `LanguageLevel` (giữ nguyên default mỗi chỗ):

```swift
// RoleplayService.swift:42 (default "A1")
let levelBadge = LanguageLevel(rawValue: roleplay.levelId ?? 1)?.title ?? "A1"

// RoleplayService.swift:130 / :188 và CreateMyRolePlayViewModel.swift:106 (default "")
let levelBadge = LanguageLevel(rawValue: (item.levelId ?? 0))?.title ?? ""
```

`LanguageLevel(rawValue: 6)?.title` → `"C2"`. Sửa đúng MỌI level (1–6) bằng enum sẵn có,
không thêm asset, không ảnh hưởng màn Survey.

### Phương án thay thế (KHÔNG khuyến nghị)
Thêm case thứ 6 `.proficient` (level 6, cefrTitle "C2" + title/description/iconLevel) vào
`SurveyLevelTypes`. Nhược điểm: (a) màn Survey sẽ hiện thêm 1 lựa chọn C2 (có thể không
mong muốn — survey thường cap C1); (b) cần thêm asset icon `iclevelc2` (hiện chưa có).

## Verify sau khi sửa
- Vào RolePlay `C2-RE-G4-07` / `C2-RE-G2-05` → badge hiển thị **"C2"** (không còn "A1").
- A1–C1 vẫn đúng như cũ; My RolePlay (custom) C2 cũng đúng.

## Backend
KHÔNG đổi. `roleplay.levelId` đã là CEFR ordinal đúng (C2=6); gating `levelId <= profile.level`
cũng dùng ordinal nên giữ nguyên. Không có chỗ backend nào resolve sai badge.
