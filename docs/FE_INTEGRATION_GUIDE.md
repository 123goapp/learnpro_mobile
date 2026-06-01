# FE iOS — Hướng dẫn tích hợp với server linaoi-v3

Tài liệu cho team iOS để chuyển app từ server cũ sang server demo mới.

**TL;DR**:
- Đổi đúng **2 dòng URL** trong `AppConstants.swift` (`data` + `livekit`)
- Thêm **NSAppTransportSecurity exception** cho **cả 2 IP** trong `Info.plist`
- **Không sửa code** parsing/decoder/LiveKit event/ViewModel nào
- App login lại bằng tài khoản social (DB mới trống — sẽ tự tạo user khi đăng nhập)
- LiveTranslate (cặp kính/AirPods) không demo lần này — bấm sẽ fail timeout (acceptable)

---

## 1. Thông tin server mới

| Tên | URL | Port | Mô tả |
|---|---|---|---|
| Backend API (Server B) | `http://69.164.245.153` | 3000 | NestJS — toàn bộ HTTP API |
| LiveKit (Server A) | `ws://69.164.245.138` | 7880 | WebRTC realtime — agent sẽ tự cấp qua token |

⚠️ **Demo dùng plain HTTP/WS, không TLS**. Production cần thêm domain + Let's Encrypt.

---

## 2. Thay đổi trong code iOS

### 2.1. `AppConstants.swift` — đổi 2 URL

File: [`LINAOI_IOS/Resources/AppConstants.swift`](../FE_mobile_IOS_Linaoi/LINAOI_IOS/Resources/AppConstants.swift)

Tìm `struct URLs` và đổi **2 dòng**:

```swift
struct URLs {
    static let data = "http://69.164.245.153:3000"
    static let livekit = "ws://69.164.245.138:7880"
    // liveTranslate giữ nguyên — Live Translate chưa demo lần này
}
```

⚠️ Tuyệt đối **không thêm path** `/learn-pro/v1` vào `data` — `EndPoint.swift` đã ghép sẵn.

⚠️ `livekit` đổi từ `wss://...` sang `ws://...` (plain WebSocket) — bắt buộc cho demo plain-IP. Vì plain `ws://`, **bắt buộc** thêm ATS exception ở §2.2.

### 2.2. `Info.plist` — cho phép plain HTTP cho IP demo

iOS App Transport Security (ATS) mặc định block plain HTTP. Cần exception:

Mở `LINAOI_IOS/Info.plist`, thêm:

```xml
<key>NSAppTransportSecurity</key>
<dict>
    <key>NSExceptionDomains</key>
    <dict>
        <key>69.164.245.153</key>
        <dict>
            <key>NSExceptionAllowsInsecureHTTPLoads</key><true/>
            <key>NSIncludesSubdomains</key><false/>
            <key>NSExceptionMinimumTLSVersion</key><string>TLSv1.0</string>
            <key>NSExceptionRequiresForwardSecrecy</key><false/>
        </dict>
        <key>69.164.245.138</key>
        <dict>
            <key>NSExceptionAllowsInsecureHTTPLoads</key><true/>
            <key>NSIncludesSubdomains</key><false/>
            <key>NSExceptionMinimumTLSVersion</key><string>TLSv1.0</string>
            <key>NSExceptionRequiresForwardSecrecy</key><false/>
        </dict>
    </dict>
</dict>
```

**Quan trọng:**
- Chỉ dùng exception cho 2 IP cụ thể này, KHÔNG dùng `NSAllowsArbitraryLoads = true` global (Apple sẽ reject submit App Store).
- Exception này **cover cả `ws://`** (WebSocket plain) — đủ cho LiveKit connect tới Server A.
- ⚠️ Setup này CHỈ dùng cho demo nội bộ. **Không submit App Store** với plain `ws://` IP — Apple sẽ flag. Production phải có domain + WSS (xem §10).

### 2.3. LiveKit URL — đã đổi ở §2.1

iOS app **đang hard-code** LiveKit URL trong `AppConstants.URLs.livekit` và truyền sang `LiveKitService.shared.connect(url:..., token:...)` — không đọc từ response.

→ Bắt buộc đổi `AppConstants.URLs.livekit = "ws://69.164.245.138:7880"` (đã ghi ở §2.1).

**Cách activate LiveKit thật trong demo flow:**
- iOS gọi `POST /learn-pro/v1/token-livekit/generate-learn-path` (body: `{userId, lessonId}`)
- Backend (Server B) ký token với `LIVEKIT_API_KEY=API93ba83741abf688d` + `LIVEKIT_API_SECRET=...`
- Backend trả `{ token, roomName }`
- iOS connect `wss://69.164.245.138:7880` với token đó
- LiveKit Server A xác nhận token (cùng API_KEY/SECRET) → cho vào room
- Agent (Tab1 hoặc RolePlay) tự join room dựa trên metadata
- WebRTC media chảy qua UDP 50000-50100 trực tiếp đến IP 69.164.245.138

**Đã verify:** LiveKit config `use_external_ip: true` → advertise IP `69.164.245.138` cho ICE candidates → iOS UDP reach server OK.

**LiveTranslate không demo lần này**: `AppConstants.URLs.liveTranslate` giữ nguyên `wss://livekitlearn2.nowtechai.com`. Nếu user bấm vào LiveTranslate trong app, sẽ fail (timeout) — accept cho demo này.

---

## 3. Những thứ KHÔNG cần đổi

Theo nguyên tắc **additive-only** ([AGENT_CONTRACT.md](AGENT_CONTRACT.md) §1), **mọi shape sau giữ nguyên 100%**:

### 3.1. HTTP API response shapes
- `LessonDetailResponse` ✓
- `UnitResponse`, `UnitDetailResponse` ✓
- `RoleplayLiveKitResponse`, `RoleplayLiveKitDetailResponse` ✓
- `LiveKitTokenResponse` ✓
- `GetResultLearningResponse`, `GetResultSpeakResponse`, `GetResultAllResponse` ✓
- `EvaluateSpeakResponse`, `LearningScoreResponse` ✓
- `LoginResponse`, `UserProfileResponse`, `ProfileSettingsResponse` ✓
- … toàn bộ 50+ Response model trong `Domain/Entities/Models/Response/`

Backend mới có thể trả thêm **field optional** trong response (Swift `Codable` bỏ qua key lạ → an toàn).

### 3.2. HTTP endpoint paths
Toàn bộ 80+ endpoint trong [EndPoint.swift](../FE_mobile_IOS_Linaoi/LINAOI_IOS/Domain/Entities/API/EndPoint.swift) giữ nguyên path + method + query params + body.

### 3.3. LiveKit data channel events
7 event shape mà `LiveKitLessonEvent.parse` xử lý đều preserved:
- `{type: "lesson.completed", message}` ✓
- `{type: "lesson.progress", completedSteps, totalSteps, percent, progressId?, stepType?}` ✓
- `{type: "completed_tasks", tasks: [int]}` (+ legacy `{taskIds: [int]}` fallback) ✓
- `{type: "evaluation_message", message.type: "evaluation.result"}` với `message.data.data.rawAssessmentResponse.scores[]` ✓
- `{type: "evaluation_message", message.type: "evaluation.skipped"}` ✓
- `{type: "agent.state", ...}` (FE đang return nil — vẫn vậy) ✓
- `{type: "first_user_message", ...}` (FE return nil — vẫn vậy) ✓

### 3.4. Text stream topics
- `lk.transcription` — AI chunks + user transcripts ✓
- Attribute `lk.transcription_final="true"` ✓

→ **Code Swift KHÔNG cần sửa**.

---

## 4. Behavior khác biệt cần biết

### 4.1. DB hiện tại trống hoàn toàn

| Endpoint | Trước | Bây giờ |
|---|---|---|
| `GET /learning?userId=...` | Trả lessons | **Trả `[]`** (empty) |
| `GET /roleplay-livekit?userId=...` | Trả categories | **Trả `{}`** (empty) |
| `GET /characters` | Trả character list | **Trả `[]`** |
| `POST /auth/login/social` | Login user cũ | **Tạo user mới** (vì DB không có user cũ) |

**Hành vi UI mong đợi**:
- Tab 1 hiển thị empty state — không có unit/lesson nào.
- Tab 3 RolePlay hiển thị empty.
- Onboarding flow (survey, create plan) chạy bình thường.

→ Sau khi seed/restore data, các endpoint sẽ trả về như bình thường.

### 4.2. `lesson.progress.progressId` có thể `null` thường xuyên hơn

Agent mới CHỈ emit `progressId` khi `stepType ∈ {vocabulary, grammar, blank}`.
Các step `greeting` và `conversation` → `progressId = null`.

FE đã handle case này (xem [LessonDetailViewModel.swift:3799](../FE_mobile_IOS_Linaoi/LINAOI_IOS/Presentation/Scenes/LessonDetail/LessonDetailViewModel.swift:3799) — `progressId: Int?`) — nên không có vấn đề. Chỉ là score badge chỉ hiện cho 3 step type này.

### 4.3. Pronunciation evaluation có thể skip nhiều hơn

Agent có **language gate** (cld3 thay bằng lingua-py): nếu user nói tiếng Việt (hoặc ngôn ngữ khác English) trong vocab/fill_blank → agent emit `evaluation_message.skipped` thay vì score.

FE đã handle `liveKitDidReceiveEvaluationSkipped()` → score badge ẩn → tiếp tục bình thường.

### 4.4. stepType taxonomy đã chuẩn hoá

Server emit ra event `lesson.progress.stepType` chỉ 1 trong 5 giá trị:
```
greeting | vocabulary | conversation | blank | grammar
```

Nếu FE có code nào switch case theo stepType, đảm bảo handle 5 giá trị trên (đã verify code hiện tại OK — `LessonResultUIModel.swift`, `SpeakResultUIModel.swift`, `RoleplayResultUIModel.swift` đều handle).

### 4.5. Coin reward

Khi RolePlay loại `ROLEPLAY` hoặc `CUSTOM` hoàn thành, user nhận 30 coin (logic backend tự xử lý). Loại `LEARNING` (Tab 3 trong LearnPath) không reward riêng (reward theo lesson complete).

---

## 5. Test plan cho team iOS

### 5.1. Smoke test (5 phút)

```
1. Build app với URL mới
2. Login bằng social (Google/Apple/Facebook) — phải tạo user mới thành công
3. Onboarding: survey + create plan — flow chạy hết
4. Vào Tab 1 (Home) — UI hiển thị (kể cả empty)
5. Mở Profile — hiển thị info
```

### 5.2. After seed data — full flow

Sau khi backend team seed lesson/roleplay, lặp lại:

```
1. Tab 1 Learning: chọn 1 lesson → vào LessonDetail
2. Bấm Learning (Tab nội bộ trong LessonDetail):
   - LiveKit connect thành công
   - AI nói opening (Tiếng Việt) — `lk.transcription` chunk events
   - Progress bar update từng step (lesson.progress events)
   - User nói English → score badge hiện (evaluation_message.result event)
   - Hoàn thành → màn complete + coin reward (lesson.completed event)
3. Tab 2 Speak: tương tự
4. Tab 3 RolePlay trong lesson: 3 task tick xanh đúng (completed_tasks event)
5. Standalone RolePlay (tab dưới cùng): scenario flow + 30 coin reward
6. Custom RolePlay: tạo scenario → có tasks tự gen → flow chạy
7. Resume: kill app giữa lesson → mở lại → tiếp tục đúng step
```

### 5.3. Network failure tests

```
1. Tắt wifi giữa lesson — LiveKit show "no internet" state
2. Bật lại → reconnect tự động
3. Backend timeout → graceful error
```

### 5.4. Edge cases

```
1. User nói tiếng Việt khi vocab/blank step → evaluation skipped, không có score badge
2. User skip vocab item 2 lần → AI confirm rồi advance
3. Pronunciation score = 0 → vẫn render OK
```

---

## 6. Internal endpoints — TUYỆT ĐỐI không gọi từ FE

Backend mới có thêm 2 endpoint INTERNAL chỉ cho agent dùng:

```
GET /learn-pro/v1/internal/agent-context/learning/:lessonId
GET /learn-pro/v1/internal/agent-context/roleplay/:roleplayId
```

→ Yêu cầu header `X-Internal-Key`. iOS app **không** cần biết/dùng.

---

## 7. Debugging — đọc log server

Khi gặp lỗi, team iOS có thể cần thông tin từ server. Backend team có thể truy:

```bash
ssh root@69.164.245.153
docker logs -f linaoi-backend           # HTTP request log
docker logs -f linaoi-agent-learnpath   # Tab 1 agent
docker logs -f linaoi-agent-roleplay    # RolePlay agent
ssh root@69.164.245.138
docker logs -f linaoi-livekit           # LiveKit room events
```

Mỗi HTTP request có format:
```
[HTTP] GET /learn-pro/v1/health/live -> 200 (1ms) | ...
```

→ Đối chiếu timestamp với crash report iOS.

---

## 8. Checklist cho team iOS

- [ ] **2 dòng** trong `AppConstants.swift`:
  - [ ] `static let data = "http://69.164.245.153:3000"`
  - [ ] `static let livekit = "ws://69.164.245.138:7880"`
- [ ] `Info.plist` thêm `NSAppTransportSecurity` exception cho **cả 2 IP** (69.164.245.153 + 69.164.245.138)
- [ ] LiveTranslate URL giữ nguyên (`liveTranslate` không demo)
- [ ] Build + run trên simulator
- [ ] Smoke test §5.1
- [ ] Confirm các API response decode OK (không crash JSONDecoder)
- [ ] Confirm LiveKit connect OK khi vào Tab 1 / Tab 3 / FreeTalk
- [ ] Báo backend team: cần seed lesson/roleplay data trước khi test full flow

---

## 9. Liên hệ + escalate

| Vấn đề | Liên hệ | Logs cần |
|---|---|---|
| HTTP 401/403 | Backend team | `docker logs linaoi-backend` |
| LiveKit không connect | Backend + Server A | `docker logs linaoi-livekit` |
| Agent không vào room | Agent team | `docker logs linaoi-agent-*` |
| iOS decode crash | iOS team | Console.app log từ device |
| Lesson không hiện | DB chưa seed | check `SELECT count(*) FROM learning_lesson` |

---

## 10. Production-readiness checklist (sau demo)

Khi muốn lên thật, làm thêm:

- [ ] Mua domain → trỏ A record về 2 IP
- [ ] Caddy/nginx reverse proxy + Let's Encrypt → HTTPS + WSS
- [ ] Đổi `AppConstants.URLs.data` sang `https://api.linaoi.com` (hoặc tương tự)
- [ ] Xóa `NSAppTransportSecurity` exceptions (HTTPS không cần)
- [ ] Rotate tất cả keys đã exposed trong chat demo (Firebase, OpenAI nếu có, JWT, LiveKit, DB password)
- [ ] Setup automated DB backup (pg_dump daily)
- [ ] Setup monitoring (Sentry, Grafana, alerting)
- [ ] Setup CI/CD để deploy code update tự động

---

End of FE integration guide.
