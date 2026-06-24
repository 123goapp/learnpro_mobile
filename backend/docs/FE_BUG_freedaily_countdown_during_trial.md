# Time Limit Daily reset trong Premium Trial — ✅ FIX Ở BACKEND (FE KHÔNG cần đổi)

**Ngày:** 2026-06-24 · **Phạm vi:** Backend (`linaoi-v3/backend`) · **FE-impact = 0**

> ⚠️ **CẬP NHẬT — đảo hướng fix.** Bản đầu của file này đề xuất "FE ẩn countdown khi `premiumTrial.active`" dựa trên giả định **trial được MIỄN free-daily**. **Sai logic sản phẩm.** Chốt đúng (user 2026-06-24): **Premium Trial 10' (quyền tutor) và Time Limit Daily 5' (quota AI/ngày) HOÀN TOÀN ĐỘC LẬP** — user Free (kể cả đang trial) chỉ được **5' AI/ngày**. Vì vậy fix nằm ở **BACKEND**, FE **giữ nguyên** (countdown hiện trong lúc trial GIỜ là ĐÚNG).

---

## 1. Triệu chứng (trước fix)
User Free MỚI (đang Premium Trial) vào học LearningPath → countdown "Time Limit Daily" 5:00 → học → thoát/vào lại → **reset 5:00**. Chỉ thấy PROD (`FREE_DAILY_LIMIT_SECONDS=300`), DEV không thấy vì `FREE_DAILY_LIMIT_SECONDS=28800` (8h, giá trị test) che. Cùng FE code.

## 2. Root cause (backend logic SAI)
Trong lúc Premium Trial (`premiumTrialActive=true && premiumTrialUsed=false`):
- `getFreeDailyLimitState` (đọc) cũ: `if (PAID || inActiveTrial) return notLimited` → trả **300 mỗi lần** (trial bypass free-daily).
- `updateTime` (ghi) cũ: `isEffectivelyFree = FREE && !inActiveTrial` → KHÔNG cộng `free_daily_used` trong lúc trial (chỉ cộng `premium_trial_used`) → `free_daily_reset_at` mãi NULL.

→ Free-daily "tạm dừng" suốt 10' trial → countdown lấy `remainingSeconds=300` mỗi lần vào → reset. **Verify PROD `1225acfe`:** trial_active=t, trial_used=f, trial_used_sec=63, free_used=0, reset_at=NULL → BE trả **300**.

## 3. Fix (BACKEND — `user.service.ts`, BE-impact FE = 0)
Bỏ điều kiện trial khỏi free-daily ở **2 chỗ** → free-daily 5'/ngày áp cho MỌI user FREE độc lập trial:
```ts
// getFreeDailyLimitState — chỉ PAID mới miễn
if (u.paymentStatus === PaymentStatus.PAID) return notLimited;          // bỏ "|| inActiveTrial"

// updateTime — cộng free_daily cho mọi FREE (kể cả đang trial)
const isEffectivelyFree = user.paymentStatus === PaymentStatus.FREE;    // bỏ "&& !inActiveTrial"
```
→ Trong lúc trial: `premium_trial_used` (quyền tutor) **VÀ** `free_daily_used` (quota AI) chạy **song song, độc lập**. Free-daily đếm đúng → countdown 5' giảm bình thường, hết 5' → `limited=true` (chặn AI qua `FreeUsageGuard`) **dù vẫn còn quyền tutor premium**. Trial 10' tutor trải qua ~2 ngày (5'/ngày, vì usage cap bởi daily).

## 4. FE — KHÔNG cần đổi gì
- Countdown "Time Limit Daily" hiện trong lúc trial **GIỜ là ĐÚNG** (daily áp dụng) → cứ hiển thị `freeDailyLimit.remainingSeconds` từ response BE như hiện tại.
- Response shape KHÔNG đổi (vẫn `{limited, usedSeconds, limitSeconds, remainingSeconds, resetAt, ...}` + `premiumTrial`).

## 5. Verify
1. Tài khoản Free MỚI (đang trial) → học → countdown 5' **GIẢM bình thường** → thoát/vào lại → **đếm tiếp đúng** (vd 1:30), KHÔNG reset.
2. Học liên tục >5' → `free_daily_limited=true` → chặn AI (popup hết quota) DÙ trial chưa hết.
3. (BE) `getFreeDailyLimitState` user đang trial: `remaining = 300 − free_daily_used` (không còn cứng 300); `premium_trial_used_seconds` vẫn tăng song song.
