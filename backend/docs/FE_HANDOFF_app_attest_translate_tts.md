# FE HANDOFF — App Attest cho Translate + Text-to-Voice (phương án B: session-token)

**Ngày:** 2026-06-24 · **Mục tiêu:** chặn app giả gọi 2 dịch vụ AI `translate.linaoi.com` + `speech.linaoi.com` mà **KHÔNG thêm latency per-call** (TTS/translate gọi rất nhiều/màn).

---

## Ý tưởng (khác token-livekit)
token-livekit gửi **assertion mỗi request** (assertion 1 lần/phiên → chịu được). Translate/TTS là **per-item** (nhiều call/màn) → assertion mỗi call quá nặng. Thay vào đó:

1. FE verify App Attest **1 lần** → backend cấp **`attest_session_token`** ngắn hạn (TTL mặc định **60'**).
2. Mọi request translate + TTS chỉ cần **đính token đó** (header) → 2 service verify **cục bộ HMAC** (0 latency thêm, không gọi backend).
3. Token hết hạn → FE **tự refresh** (1 assertion) — trong suốt, on-demand.

---

## Luồng FE cần làm

### B1. Lấy `attest_session_token` (khi chưa có / đã hết hạn)
Tái dùng `AppAttestService` sẵn có (challenge + assertion — y như đang làm cho token-livekit), nhưng gọi endpoint MỚI:

```
GET  /learn-pro/v1/attest/challenge           (api.linaoi.com, đã có)
       → { data: { challenge } }
   → clientDataHash = SHA256(Data(base64Decode(challenge)))     // y hệt token-livekit
   → assertion = DCAppAttestService.generateAssertion(keyId, clientDataHash)

POST /learn-pro/v1/attest/session             (api.linaoi.com, MỚI, Bearer JWT)
   body { "keyId": <keyId>, "assertion": <assertion base64>, "challenge": <challenge> }
   → { data: { valid: true, token: "<attest_session_token>", expiresIn: 3600 } }
```
- Lưu `token` + thời điểm hết hạn = `now + expiresIn - 60s` (trừ 60s buffer).
- Nếu `data.valid == false` (vd `reason: "KEY_NOT_REGISTERED"`) → đảm bảo đã `POST /attest/register` trước (như token-livekit), rồi thử lại.

### B2. Đính token vào MỌI request Translate + TTS
- **Translate:** `POST https://translate.linaoi.com/now/v1/translate/free`
- **TTS:** `POST https://speech.linaoi.com/now/v1/ai-proxy/text-to-speech`

Thêm header (NGOÀI `Authorization: Bearer <JWT>` vẫn giữ):
```
X-App-Attest-Session: <attest_session_token>
```

### B3. Refresh on-demand
Trước khi gọi translate/TTS:
- Nếu chưa có token **hoặc** đã quá hạn → chạy **B1** lấy token mới rồi mới gọi.
- Token còn hạn → dùng luôn.
- (Nên có 1 lock/serialize để nhiều call song song không cùng refresh — giống `refreshLoop` JWT.)

> Vì refresh là on-demand + trong suốt: "rất lâu sau mới TTS" vẫn chạy — chỉ tốn ~0.5–1s ở **lần đầu sau khi hết hạn** (1 assertion), KHÔNG bao giờ bị block.

---

## Quan trọng
- `attest_session_token` là **HS256 ký bằng secret RIÊNG** (không phải JWT auth). **KHÔNG** dùng nó thay `Authorization` — vẫn gửi Bearer JWT như cũ. Nó CHỈ đi ở header `X-App-Attest-Session`.
- **Monitor-first:** backend 2 service đang `ATTEST_ENFORCE=false` → **thiếu/sai token KHÔNG bị chặn** (chỉ log). FE có thể deploy dần; khi log sạch trên DEV mới bật enforce.
- App Store/TestFlight = genuine → assertion + session-token hợp lệ. Bản sideload/sửa → không tạo được assertion → không lấy được token → (khi enforce) bị chặn ở translate/TTS.

## Verify (sau khi FE xong, trên DEV)
1. Bật ENV trên DEV (backend + 2 service): `ATTEST_SESSION_SECRET` (giống nhau), `ATTEST_SESSION_TTL_SEC=3600`. Backend đang có `APP_ATTEST_*` (Team/Bundle/RootCA) đủ để verify assertion.
2. FE gọi translate/TTS với `X-App-Attest-Session` → log 2 service KHÔNG có `[ATTEST-SHADOW] ... reason=` (nghĩa là token verify OK). Thiếu token → thấy `[ATTEST-SHADOW] ... reason=MISSING_ATTEST_SESSION enforce=false` (monitor, vẫn chạy).
3. Khi sạch → set `ATTEST_ENFORCE=true` cho 2 service.
