# Handoff FE — App Attest (chống client giả gọi API) · Mục 3 "Attestation"

> **Tình trạng (2026-06-21):** FE **chưa tích hợp** gì cho attestation (grep `AppAttest|DeviceCheck|AppCheck` = rỗng; pbxproj không có `FirebaseAppCheck`). Bảng phân công ghi FE "✅" là **chưa đúng**. Doc này mô tả phần FE cần làm để BE verify được.
>
> **App này iOS-only → dùng Apple App Attest (`DCAppAttestService`) trực tiếp** (không cần Firebase App Check — Firebase chỉ bọc lại App Attest).

---

## 0. Làm rõ: "ký app qua App Store Connect" KHÔNG phải attestation runtime

| | Bảo vệ gì |
|---|---|
| Ký app / phân phối App Store Connect | Binary là **bản thật** của dev. **KHÔNG** chặn `curl`/script/client giả/replay gọi thẳng API. |
| **App Attest runtime** (doc này) | Mỗi request kèm **assertion phần cứng (Secure Enclave)** → BE verify với Apple → **chỉ app THẬT trên máy THẬT mới gọi được API**. |

Mục tiêu mục 3 = chặn **bot/script/client giả** gọi API (trộm usage). Chỉ ký App Store **không đạt** mục tiêu này.

⚠️ **Đây là defense-in-depth.** Các lớp BE đã có (JWT auth + IDOR guard + quota server-side + session-revoke) đã chặn phần lớn lạm dụng. App Attest là lớp THÊM "chỉ app thật mới gọi được" — làm khi có nguồn lực, không chặn release.

---

## 1. Kiến trúc luồng (FE ↔ BE)

```
A. ĐĂNG KÝ KHÓA (1 lần / mỗi lần cài app — lưu keyId vào Keychain)
   FE: DCAppAttestService.isSupported?  (false trên Simulator → xem §5 bypass)
   FE → BE  GET  /attest/challenge                 → { challenge }   (nonce 1 lần, BE giữ Redis TTL ngắn)
   FE: keyId = generateKey()
   FE: attestation = attestKey(keyId, clientDataHash = SHA256(challenge))
   FE → BE  POST /attest/register { keyId, attestation(base64), challenge }
   BE: verify attestation với Apple (cert chain → Apple App Attest Root CA, nonce khớp challenge,
       appId = <TeamID>.<BundleID>, lấy publicKey + counter=0) → lưu {keyId → publicKey, counter} theo userId
   FE: lưu keyId vào Keychain (tái dùng cho mọi request sau)

B. MỖI REQUEST (hoặc mỗi phiên — xem §4 "tần suất")
   FE → BE  GET  /attest/challenge                 → { challenge }   (hoặc tái dùng nonce ngắn hạn)
   FE: assertion = generateAssertion(keyId, clientDataHash = SHA256(challenge))
   FE: gắn header  X-App-Attest-Key-Id: <keyId>
                   X-App-Attest-Assertion: <assertion base64>
                   X-App-Attest-Challenge: <challenge>          (để BE biết nonce nào)
   BE (guard): tra publicKey theo keyId → verify chữ ký assertion trên clientDataHash →
       check counter TĂNG (chống replay) → cập nhật counter. Sai → 401 (khi enforce).
```

---

## 2. Phần FE cần làm (Swift — `DeviceCheck` framework)

```swift
import DeviceCheck
import CryptoKit

let service = DCAppAttestService.shared

// (1) Kiểm tra hỗ trợ — App Attest CHỈ chạy trên thiết bị thật (không Simulator), iOS 14+.
guard service.isSupported else { /* §5: bypass dev / bỏ qua */ return }

// (2) Đăng ký khóa (1 lần/cài đặt). Lưu keyId vào Keychain.
service.generateKey { keyId, err in
    guard let keyId else { return }
    // lấy challenge từ BE: GET /attest/challenge
    let challenge: Data = ...        // nonce từ BE (Data)
    let clientDataHash = Data(SHA256.hash(data: challenge))
    service.attestKey(keyId, clientDataHash: clientDataHash) { attestation, err in
        guard let attestation else { return }
        // POST /attest/register { keyId, attestation: attestation.base64EncodedString(), challenge }
        // BE verify OK → lưu keyId vào Keychain (SessionService/Keychain wrapper sẵn có)
    }
}

// (3) Mỗi request (hoặc mỗi phiên): tạo assertion + gắn header.
func attestHeaders(keyId: String, challenge: Data) async throws -> [String: String] {
    let clientDataHash = Data(SHA256.hash(data: challenge))
    let assertion = try await service.generateAssertion(keyId, clientDataHash: clientDataHash)
    return [
        "X-App-Attest-Key-Id": keyId,
        "X-App-Attest-Assertion": assertion.base64EncodedString(),
        "X-App-Attest-Challenge": challenge.base64EncodedString()
    ]
}
```

**Tích hợp vào `EndPoint.swift`** (chỗ đang gắn `Authorization`, dòng ~447–459): thêm 3 header trên cho các request **cần bảo vệ** (ít nhất: `token-livekit/*`, `evaluation/*`, `chat-roleplay-livekit/*`, các route AI tốn tiền). Có thể bỏ qua cho login/health.

---

## 2bis. ⚠️ TRẠNG THÁI THỰC TẾ + VIỆC FE CÒN THIẾU (quan sát log live BE 2026-06-23)

BE đã monitor trên DEV. Soi log traffic FE thật cho thấy:

| Bước (theo §2) | Trạng thái |
|---|---|
| (1) `generateKey` + (2) `attestKey` → `POST /attest/register` | ✅ **ĐÃ LÀM** — 13 key đăng ký, BE lưu publicKey OK |
| (3) `generateAssertion` + gắn **3 header** lên request bảo vệ | ❌ **CHƯA LÀM** — BE log `[APP-ATTEST-SHADOW] missing-assertion path=/token-livekit/...` |

→ **FE CHỈ CÒN bước (3): mỗi lần gọi route bảo vệ phải tạo assertion + gắn 3 header.** Cụ thể cho `token-livekit/generate-*` (mở phiên AI):

```swift
// NGAY TRƯỚC khi gọi token-livekit (mỗi phiên AI):
let keyId = /* keyId đã lưu Keychain lúc register */
// a) Xin challenge MỚI (BE single-use — KHÔNG tái dùng challenge cũ):
let challengeB64: String = await api.get("/attest/challenge").data.challenge   // BE bọc {success,message,data:{challenge}}
let challenge = Data(base64Encoded: challengeB64)!
// b) Assertion:
let clientDataHash = Data(SHA256.hash(data: challenge))                         // PHẢI = SHA256(challenge Data)
let assertion = try await DCAppAttestService.shared.generateAssertion(keyId, clientDataHash: clientDataHash)
// c) Gắn 3 header vào CHÍNH request token-livekit:
request.setValue(keyId, forHTTPHeaderField: "X-App-Attest-Key-Id")
request.setValue(assertion.base64EncodedString(), forHTTPHeaderField: "X-App-Attest-Assertion")
request.setValue(challengeB64, forHTTPHeaderField: "X-App-Attest-Challenge")    // gửi nguyên base64 BE đã cấp
```

**4 điểm THEN CHỐT (sai 1 trong số này → BE verify fail):**
1. **`clientDataHash` = `SHA256(challenge Data)`** ở CẢ register (bước 2) LẪN assertion (bước 3) — `challenge Data` = `Data(base64Encoded: challengeB64)`, KHÔNG phải SHA256 của chuỗi base64. (Doc §2 đã đúng; xác nhận khi register kế của BE KHÔNG log `NONCE_MISMATCH`.)
2. **Challenge SINGLE-USE:** BE xoá nonce khỏi Redis sau lần verify đầu → mỗi assertion phải xin `GET /attest/challenge` MỚI ngay trước. Không cache/tái dùng.
3. **Header `X-App-Attest-Challenge` = nguyên chuỗi base64** BE cấp (không phải clientDataHash, không phải Data).
4. **`keyId`** trong header = đúng keyId đã register cho user đó (BE tra `app_attest_keys` theo `keyId`+`userId`).

**Tần suất (khuyến nghị PHASE 1 — đơn giản nhất để tiến tới enforce):**
- Chỉ assert trên **`token-livekit/generate-*`** (cổng mở phiên AI = ~90% chi phí). 1 challenge + 1 assertion / phiên AI.
- `evaluation/*` và `chat-roleplay-livekit/*` per-utterance (nhiều) → PHASE 1 BE sẽ **thu hẹp scope chỉ còn token-livekit** (env `APP_ATTEST_PROTECTED_PREFIXES`) để FE không phải assert mỗi câu. Mở rộng sau khi token-livekit chạy ổn.

**Edge (giữ nguyên §5):** `!isSupported` (Simulator) → BỎ 3 header (BE monitor không chặn; enforce thì BE cần whitelist hoặc FE chỉ bỏ ở DEV build). `generateAssertion` lỗi `invalidKey`/reinstall → quay lại bước (1)(2) register lại rồi mới assert.

**FE tự verify ĐÚNG:** sau khi wire bước (3), gọi token-livekit → BE **KHÔNG còn log `missing-assertion`** cho path đó (và không `invalid`). Báo BE để soi log xác nhận `verified`.

---

## 3. Phần BE — ✅ ĐÃ BUILD (2026-06-23, MONITOR mode; chưa deploy DEV — chờ duyệt)

Module `app-attest/` đã code xong (config + entity + migration + service + 2 route + guard GLOBAL + test 7/7 pass, tsc sạch). **Monitor mode**: chưa chặn gì; FE tích hợp theo contract dưới đây.

**Response bọc envelope chuẩn LINAOI `{ success, message, data }`** (FE đọc `data.*`):

| Endpoint | Request | Response `data` |
|---|---|---|
| `GET /learn-pro/v1/attest/challenge` | (AuthGuard — Bearer token) | `{ challenge }` — nonce base64, Redis TTL ~5' (`APP_ATTEST_CHALLENGE_TTL_SEC`), **single-use** |
| `POST /learn-pro/v1/attest/register` | `{ keyId, attestation(base64), challenge }` (Bearer token) | `{ registered: true, verified: bool }` — `verified=false` ở monitor khi chưa đủ config (vẫn lưu publicKey) |

**Guard `AppAttestGuard`** (GLOBAL, đăng ký APP_GUARD ở app.module): đọc 3 header `X-App-Attest-Key-Id` / `X-App-Attest-Assertion` / `X-App-Attest-Challenge` trên các route trong `APP_ATTEST_PROTECTED_PREFIXES` (mặc định `token-livekit`, `evaluation`, `chat-roleplay-livekit`); verify chữ ký ES256 + counter tăng. **Monitor**: log `[APP-ATTEST-SHADOW]`, KHÔNG chặn. **Enforce** (`APP_ATTEST_ENFORCE=true`): 401 nếu thiếu/sai assertion.

**Crypto**: tự verify cert-chain Apple bằng `node:crypto` (X509Certificate) + CBOR decoder tối giản tự viết — **KHÔNG thêm dependency** (`node-app-attest`...). App Attest **không qua Firebase**.

**ENV ops cần set TRƯỚC khi có tác dụng** (chưa set Team/Bundle ID → guard **NO-OP fail-open**, app chạy như chưa có gì):
```
APP_ATTEST_TEAM_ID=<Apple Team ID>          # vd ABCDE12345
APP_ATTEST_BUNDLE_ID=<Bundle ID app iOS>    # vd com.linaoi.app  → appId = Team.Bundle
APP_ATTEST_ENV=development                   # development (TestFlight/dev) | production (App Store)
APP_ATTEST_ENFORCE=false                     # false = monitor (mặc định); true = enforce
APP_ATTEST_ROOT_CA_PEM=<Apple App Attest Root CA, PEM>   # cần để verify cert-chain (phase enforce)
```

> ⚠️ **Cert-chain/CBOR/nonce verify cần REAL-DEVICE test vectors validate TRƯỚC khi `APP_ATTEST_ENFORCE=true`** (Simulator `isSupported=false`). Monitor không chặn nên deploy + thu data trước an toàn.

---

## 4. Tần suất assertion (FE quyết, cân bằng bảo mật / pin & mạng)
- **Mỗi request** = chặt nhất nhưng tốn (Secure Enclave + 1 nonce/req).
- **Mỗi phiên / mỗi N phút** = nhẹ hơn, vẫn chặn được client giả (đủ cho threat "bot gọi API").
- **Khuyến nghị:** assert khi **bắt đầu phiên AI** (xin token-livekit) + refresh định kỳ. Không cần mọi GET nhỏ.

## 5. Gotchas BẮT BUỘC xử lý
- **Simulator KHÔNG hỗ trợ** App Attest (`isSupported == false`) → cần cờ **bypass cho dev/CI** (BE có env `APP_ATTEST_ENFORCE=false` ở DEV; FE bỏ header khi `!isSupported`). Đừng để dev không vào được app.
- **Reinstall app = keyId mất** (Keychain có thể giữ, nhưng key gắn với install) → FE phải **tự đăng ký lại** khi `generateAssertion` lỗi `invalidKey` → quay lại bước (2).
- **Counter phải tăng đơn điệu** (BE lưu, chống replay). FE không cần quản; BE check.
- **Lần đầu/đang chờ verify**: đừng block UI — chạy nền, fail-open ở monitor.
- iOS **< 14**: không có App Attest → quyết định: chặn hay cho qua (tùy min iOS target).

## 6. Rollout (an toàn, không vỡ app — giống session-revoke đã làm)
1. FE ship App Attest (gắn header) → BE `APP_ATTEST_ENFORCE=false` (**monitor**: log request thiếu/ sai assertion, KHÔNG chặn).
2. Theo dõi log: tỉ lệ request CÓ assertion hợp lệ tăng dần (user cập nhật app).
3. Khi đa số đã gửi assertion hợp lệ → bật `APP_ATTEST_ENFORCE=true` (**enforce**: 401 nếu thiếu/sai).
4. Giữ bypass cho Simulator/dev mãi mãi.

## 7. Tham chiếu
- Apple: [Establishing your app's integrity](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity) (`DCAppAttestService`).
- Liên quan trong repo: `docs/FE_BUG_token_expiry_retry.md` (cùng phong cách handoff), §6 CLAUDE.md (Security/P1–P4 — các lớp bảo mật đã có).

---

**Tóm tắt cho FE:** BE **đã build xong** (2 endpoint `/attest/challenge` + `/attest/register` + guard GLOBAL monitor) — xem contract §3. FE: thêm `DeviceCheck` → `generateKey`/`attestKey` (đăng ký 1 lần qua `POST /attest/register`) + `generateAssertion` (mỗi phiên) → gắn 3 header `X-App-Attest-Key-Id`/`-Assertion`/`-Challenge` vào request route AI. **Nhớ bypass Simulator** (`!isSupported` → bỏ header). Cấp **Team ID + Bundle ID** để ops set env. Guard đang monitor (không chặn) tới khi FE ship + real-device validate xong → mới `APP_ATTEST_ENFORCE=true`.
