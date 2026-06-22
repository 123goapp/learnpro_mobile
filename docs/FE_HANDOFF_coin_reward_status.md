# FE HANDOFF — Màn "nhận coin": thay poll getCoins bằng `GET /coins/reward-status`

**Ngày:** 2026-06-22 · **BE đã xong + test** (chờ deploy DEV).

## Vấn đề (tóm tắt)
`CoinService.pollForCoin` poll `getCoins` tìm **"tx MỚI kể từ `receive()`"** (`hasNewTransaction`). Nhưng
BE grant coin ở **choke-point** (request/thời điểm KHÁC + idempotent + buffer 5'). → tx "mới" lúc
thấy lúc không → **lúc lỗi lúc không**, dù coin ĐÃ cộng. Không sửa được từ baseline FE (race).

## Giải pháp: BE thêm endpoint DETERMINISTIC, FE đọc `rewarded`
**`GET /learn-pro/v1/coins/reward-status`** (auth Bearer, query `userId` phải = token sub).

Query:
| param | bắt buộc | ghi chú |
|---|---|---|
| `userId` | ✓ | = chính user |
| `source` | ✓ | string source (xem bảng dưới) |
| `lessonId` | ✓ với completion / ✗ với milestone | id KHỚP key choke-point (xem bảng) |

Response:
```jsonc
{ "success": true, "message": "FETCH_SUCCESS",
  "data": { "rewarded": true, "amount": 20, "balanceAfter": 132 } }
```
- `rewarded=true` → coin của (source, lessonId) **CHẮC CHẮN đã được cộng** → show gift, set balance = `balanceAfter`, amount = `amount`.
- `rewarded=false` → chưa cộng (choke-point chưa fire) → thử lại sau 1-2s (deterministic, không race); hết retry mà vẫn false → mới báo lỗi.

## FE phải sửa: `CoinService.swift`
Trong `pollForCoin`, **thay** `getCoins` + `hasNewTransaction(...)` bằng gọi `reward-status`:
```swift
// MỖI attempt:
let res = try await apiService.request(from: .coinRewardStatus(userId: userId, source: source.source, lessonId: lessonId))
if res.data?.rewarded == true {
    // success — set balance = res.data.balanceAfter, hiện claim state với amount = res.data.amount
    giftView.setClaimState(); return
}
// else: sleep 2s, retry (tối đa 3 lần). Hết → UnderstandErrorView (giờ chỉ khi coin THẬT chưa cộng / mạng lỗi).
```
- **BỎ** `previousData`, `requestTime`, `hasNewTransaction` (không còn cần — không so "tx mới" nữa).
- `receive(source:amount:)` **thêm tham số `lessonId`** (caller đã có sẵn — xem bảng) để truyền xuống reward-status.

## Bảng (source, lessonId) theo từng gift
| Gift (caller) | `source` | `lessonId` truyền |
|---|---|---|
| LearnPath all-tabs (`LessonCompleteResultViewModel`, `.completeLesson`) | `complete_all_tabs` | **bundleId** |
| RolePlay (`RoleplayLiveViewModel`, `.completeLessonRoleplay`) | `complete_lesson_roleplay` | **roleplayId** (= `lessonId` đang dùng) |
| Tab1 Learn (`.completeLessonLearn`) | `complete_lesson_learn` | **learningLessonId** |
| Speak (`.completeLessonSpeak`) | `complete_lesson_speak` | **speakId / lessonId** |
| Milestone điểm tổng (`LearningViewModel`, `.pronunciationMilestone`) | `pronunciation_milestone_80` | **bỏ trống** (one-time/user) |

⚠️ `lessonId` phải KHỚP id mà BE dùng trong idempotency key (`complete_*:${userId}:${lessonId}:a${attempt}`)
— đúng id mà các màn FE đang truyền cho luồng hoàn thành tương ứng.

## Milestone (đạt điểm tổng ≥ 90 → +20)
BE đã **sửa** để grant đúng source `pronunciation_milestone_80` @ total≥90 (+20) — KHỚP cái FE
`loadCoinHistoryForPronMilestone` check + `receive(.pronunciationMilestone)`. Nên milestone gift cũng
chỉ cần áp luồng reward-status như trên (source `pronunciation_milestone_80`, không lessonId) là hết lỗi.
`loadCoinHistoryForPronMilestone` (check source tồn tại) giữ nguyên — vẫn đúng.

## Vì sao an toàn
- Endpoint **READ-ONLY** (không tự grant) → không exploit "claim coin bài chưa học". Grant vẫn ở
  choke-point (đã verify hoàn thành).
- Check **deterministic** theo idempotency_key (không phụ thuộc cache/thời điểm) → coin đã cộng là thấy ngay.
