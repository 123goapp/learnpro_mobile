# FE HANDOFF — Mic câm sau khi background ~10' rồi reconnect (AVAudioSession)

> Đối tượng: **team FE iOS** (`Learpro_product_mobile_V2/FE_mobile_IOS_Linaoi`).
> Scope: chỉ sửa Swift. BE/agent **không đổi** (xem mục 2 — đã loại trừ phía agent).
> Ngày soạn: 2026-06-18.

---

## 1. Triệu chứng

Đang nói chuyện voice với Agent (FreeTalk / LearnPath / RolePlay) → **ẩn app ~10 phút** → mở lại.
FE hiện "kết nối lại thành công", **gõ text thì Agent vẫn trả lời**, **nhưng nói thì mic không vào** (Agent không nghe). Phải thoát hẳn app vào lại mới hết.

---

## 2. Vì sao chốt là FE chứ không phải Agent (đã điều tra source)

- FE khi background gọi `disconnect()` **ngắt hẳn** room; khi foreground xin **token mới** và tạo `Room()` mới (`LiveKitService.connect`). Identity token = **`userId`** → **ổn định** qua reconnect (`token-livekit.controller.ts:133`).
- `livekit-agents 1.5.15` (BE): `_ParticipantAudioInputStream` đăng ký listener `track_subscribed` ở mức room và bám theo `participant_identity`. Cùng identity publish mic track mới → SDK **tự đóng stream cũ + attach stream mới** (`room_io/_input.py:195`). → **agent tự re-link audio**, không cần sửa.
- STT agent chạy **BATCH** (Silero VAD tại máy → HTTP mỗi câu), **không có WebSocket realtime** để chết sau 10' idle.

→ Agent gần như chắc chắn tự khôi phục routing. Text chạy vì đi qua **data stream mức room** (độc lập audio track). Lỗi nằm ở chỗ **FE publish lại mic nhưng audio bị câm / hoặc không publish được** sau khi `AVAudioSession` bị iOS thu hồi trong lúc background.

### Bước phân định bắt buộc TRƯỚC khi sửa (2 phút — tránh đuổi nhầm)
Reproduce (background 10' → reconnect → nói) rồi xem `docker logs` agent:

| Log agent | Nghĩa |
|---|---|
| Có `[track_subscribed] kind=audio` + `[STT] mode=BATCH` nhưng **0** dòng transcript/`user said` | Track có nhưng **khung audio câm** → đúng bug này, đi tiếp |
| **Không** thấy `track_subscribed kind=audio` sau reconnect | Mic **không publish được** (setMicrophone fail) → vẫn là FE, xem mục 5.D |
| Có `track_subscribed audio` **+ có** transcript | Không phải bug này — báo lại BE |

---

---

## ⭐ CẬP NHẬT 2026-06-18 — đã xác nhận bằng log DEV: có 2 chế độ lỗi (đều FE)

Điều tra live trên DEV (Server B) bắt được **2 kiểu lỗi khác nhau** sau khi background:

### Mode 2 (CHÍNH — "không trả lời GÌ CẢ, cả voice lẫn text") — ĐÃ XÁC NHẬN
Bằng chứng log (user `0ff1bcfb`, FreeTalk conv 166):
```
09:50:19  process exiting          ← agent phiên cũ kết thúc khi background (phòng rỗng → LiveKit đóng phòng)
reopen →  backend: KHÔNG có request mint token FreeTalk nào
          agent:   KHÔNG có "received job request", KHÔNG room mới, KHÔNG track/STT/chat
```
**Cơ chế:** LiveKit dispatch agent **tại lúc backend MINT TOKEN** (`createDispatchOnce`), KHÔNG phải lúc client join phòng. Khi background lâu → agent job kết thúc (~20s sau khi phòng rỗng). Mở lại, FE báo "connect thành công" nhưng **dùng lại token/kết nối CŨ** (SDK auto-reconnect vào phòng cũ) thay vì gọi backend xin **token mới** → **không dispatch agent mới** → FE ở trong phòng **không có agent** → nói/chat đều không ai trả lời.
**Đối chứng:** lần resume nào FE **có** gọi `loadFreeTalkLiveKitToken()` (mint token mới) thì backend dispatch agent mới (`received job request`) và **mic + text + reply đều chạy**. → bug **chập chờn** tuỳ FE có re-mint hay không.

**FIX Mode 2 (ưu tiên #1):** trên foreground-sau-background, FE phải **LUÔN mint token mới** (gọi `loadFreeTalkLiveKitToken()` / token endpoint tương ứng từng tab) để ép backend **dispatch agent mới**, và **KHÔNG dựa vào SDK auto-reconnect** vào phòng cũ (phòng cũ đã mất agent sau khi job kết thúc).
- Cụ thể trong `LiveKitService`: đường `appDidBecomeActive` → `liveKitRequestReconnect()` → `loadFreeTalkLiveKitToken()` đã đúng ý định (mint mới). Cần đảm bảo đường này **thực sự chạy** mỗi lần foreground, và **không** để `reconnect()` (dùng `lastURL`/`lastToken` cũ) hoặc SDK tự reconnect vào phòng cũ thắng trước.
- Kiểm: `appDidEnterBackground` chỉ set `isDisconnectedDueToBackground=true` khi state là `.connected/.connecting/.noInternet`. Nếu lúc background state đã là `.disconnect` (mạng rớt trước đó) thì `appDidBecomeActive` `guard` fail → **không** reconnect → FE kẹt phòng cũ. Cần phủ cả case này.
- **Cold launch:** nếu iOS kill app trong lúc background (~10'), mở lại = khởi động lại từ đầu → app về Home, KHÔNG tự vào lại FreeTalk → user tưởng "đang ở phiên cũ" nhưng thực ra chưa nối. Cần khôi phục lại màn + mint token khi quay lại.

### Mode 1 ("mic câm nhưng text VẪN trả lời") — giả thuyết, chưa bắt được trong phiên điều tra
Xảy ra khi agent **còn sống** (background ngắn / FE nối lại được agent live): text đi qua data stream → chạy; mic publish track nhưng **khung audio câm** do AVAudioSession chưa hồi → agent có `track_subscribed kind=audio` nhưng **không** có `[STT] user said`. Đây là phần mục 3–7 bên dưới (AVAudioSession).
**Dấu hiệu phân biệt khi nó xảy ra (xem log agent):** `track_subscribed kind=audio` CÓ nhưng `[STT] user said` KHÔNG (dù nói rõ) = Mode 1.

> Tóm lại: **Mode 2 là lỗi đang gặp rõ nhất + đã xác nhận** → fix trước. Mode 1 (AVAudioSession) fix kèm cho chắc.

### 🔎 Phát hiện từ ĐỌC CODE FE (2026-06-18) — 3 điểm cụ thể cần sửa
Đường file: `Learpro_product_mobile_V2/FE_mobile_IOS_Linaoi/LINAOI_IOS/`.

1. **Re-mint token bị KHÓA sau cờ background → interruption-foreground không re-mint.**
   - Đường lấy token mới DUY NHẤT: `liveKitRequestReconnect()` → `loadFreeTalkLiveKitToken()` (`.../FreeTalk/Talk/TalkViewModel.swift:1390`), chỉ gọi từ `appDidBecomeActive`.
   - `appDidBecomeActive` (`Models/Managers/LiveKitService.swift:441`) có `guard isDisconnectedDueToBackground else { return }`; cờ này chỉ = true khi app THỰC SỰ background (`LiveKitService.swift:434`).
   - ⇒ Cuộc gọi reo-không-nghe / Siri / báo thức (KHÔNG background) → cờ = false → return sớm → **không re-mint, không reconnect**. **KHÔNG có observer `interruptionNotification`** trong luồng voice (grep `interruption` ở FreeTalk + LiveKitService = rỗng).
   - **Fix:** thêm handler `AVAudioSession.interruptionNotification` (mục 5.B) cho nhánh foreground; khi `.ended`+`.shouldResume` → reactivate session + `setMicrophone` lại; nếu phòng đã mất agent thì re-mint token.

2. **Race giữa 2 đường reconnect — token-cũ có thể thắng → vào phòng KHÔNG có agent (Mode 2).**
   - `reconnect()` (`LiveKitService.swift:276`) dùng **token CŨ** (`lastURL`/`lastToken`) → KHÔNG dispatch agent mới. Được gọi ở `viewDidAppear` (`TalkViewModel.swift:491`) + khi đổi Premium (`:235`) + nhiều ViewModel khác (Roleplay/LessonDetail/LiveTranslate/LearningTrial — cùng pattern).
   - Khi foreground: `viewDidAppear`→`reconnect()` (token cũ) đua với `appDidBecomeActive`→`loadFreeTalkLiveKitToken()` (token mới). Nếu token-cũ thắng → join phòng cũ đã mất agent → câm. Khớp log DEV (backend 0 token mới trên lần fail).
   - **Fix:** trên đường foreground-sau-background, **luôn ưu tiên re-mint** (`loadFreeTalkLiveKitToken`); bỏ/hoãn `reconnect()` token-cũ ở `viewDidAppear` khi nguyên nhân là quay-lại-từ-background, hoặc cho `reconnect()` cũng đi qua mint token mới.

3. **`reconnect()` chỉ chạy khi state `.disconnect`** (`LiveKitService.swift:277` `guard case .disconnect`). Nếu SDK đã tự auto-reconnect (`.reconnecting`→`.connected`, `LiveKitService.swift:744`) vào phòng cũ thì `reconnect()` no-op và FE hiện "connect thành công" với phòng KHÔNG có agent. ⇒ Đừng tin "state .connected của SDK" = "có agent"; phải đảm bảo đã qua đường mint-token-mới.

---

## 3. Nguyên nhân gốc (phía FE)

`LiveKitService` (luồng voice) **KHÔNG quản lý `AVAudioSession`** — phó thác hoàn toàn cho `AudioManager` của LiveKit Swift SDK **2.13.0**, và **không có** observer interruption nào trong luồng voice (observer `interruptionNotification` duy nhất nằm ở `VideoView.swift`, cho video tutor — không liên quan).

Sau ~10' background, iOS **deactivate** audio session + có thể thu hồi input route. Khi foreground:
1. `appDidBecomeActive` → reconnect bằng Room mới → `setMicrophone(enabled: true)`.
2. Nhưng nếu session chưa được `setActive(true)` lại / category bị thành phần khác để lại sai mode → **audio unit WebRTC khởi động không sạch → khung mic câm** (hoặc `setMicrophone` throw → retry 3 lần rồi bỏ → không publish).

Yếu tố làm nặng thêm — **2 component khác cũng giành `AVAudioSession`**:
- `SpeechService.configureAudioSession` (`:371`) — `setCategory(.playAndRecord, mode: .default …)`, có guard skip khi LiveKit connected.
- `AudioRecorderService.setupSessionAndRecord` (`:187`) — `setCategory(.playAndRecord, mode: .measurement …)`. Mode `.measurement` để lại sau khi ghi âm → vào voice mà chưa reset về `.default` → âm lượng/route lệch.

---

## 4. Việc #1 — thêm DIAGNOSTIC LOG trước khi sửa (xác nhận đúng giả thuyết)

Thêm helper log trạng thái session quanh reconnect (gọi trong `didUpdateConnectionState(.connected)` và ngay sau `performSetMicrophone`):

```swift
private func logAudioSessionState(_ tag: String) {
    let s = AVAudioSession.sharedInstance()
    logDebug(.info, """
    [AudioSession/\(tag)] category=\(s.category.rawValue) mode=\(s.mode.rawValue) \
    options=\(s.categoryOptions.rawValue) inputAvailable=\(s.isInputAvailable) \
    otherPlaying=\(s.isOtherAudioPlaying) inputs=\(s.availableInputs?.count ?? -1)
    """)
}
```

Repro background→reconnect và so log lần **đầu** (mic OK) với lần **sau reconnect** (mic chết). Kỳ vọng thấy ở lần lỗi: `inputAvailable=false`, hoặc `mode=measurement`, hoặc category không phải `.playAndRecord`, hoặc cần `setActive(true)` lại. Đây là bằng chứng để chọn đúng fix bên dưới.

---

## 5. Các fix đề xuất (tối thiểu, trong `LiveKitService.swift`)

### A. Re-activate AVAudioSession khi reconnect xong
Trong `room(_:didUpdateConnectionState:)` nhánh `.connected` (file `LiveKitService.swift:716`), **trước** khi `setMicrophone(enabled:true)`, đảm bảo session sống + đúng category:

```swift
private func ensureVoiceAudioSessionActive() {
    let s = AVAudioSession.sharedInstance()
    do {
        if s.category != .playAndRecord || s.mode != .default {
            try s.setCategory(.playAndRecord, mode: .default,
                              options: [.defaultToSpeaker, .allowBluetooth, .mixWithOthers])
        }
        try s.setActive(true, options: .notifyOthersOnDeactivation)
    } catch {
        logDebug(.error, "ensureVoiceAudioSessionActive failed: \(error)")
    }
}
```
> ⚠️ SDK 2.13.0 tự config session khi connect. Nếu bật fix này mà thấy đè SDK gây side-effect, ưu tiên cách **SDK-native**: kiểm `AudioManager.shared` của client-sdk-swift 2.13.0 (cấu hình session + kích hoạt) thay vì gọi thẳng `AVAudioSession`. Test cả 2, giữ cách không xung đột.

### B. Xử lý interruption (cuộc gọi / Siri / báo thức / tai nghe…) — **quan trọng nhất**
Đăng ký observer trong `observeAppLifecycle()` (`LiveKitService.swift:415`):

```swift
NotificationCenter.default.addObserver(
    self, selector: #selector(handleAudioInterruption),
    name: AVAudioSession.interruptionNotification, object: nil)

@objc private func handleAudioInterruption(_ n: Notification) {
    guard
        let info = n.userInfo,
        let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
        let type = AVAudioSession.InterruptionType(rawValue: raw)
    else { return }

    switch type {
    case .began:
        logDebug(.info, "AudioSession interruption BEGAN")
    case .ended:
        let opts = (info[AVAudioSessionInterruptionOptionKey] as? UInt)
            .map(AVAudioSession.InterruptionOptions.init(rawValue:)) ?? []
        guard opts.contains(.shouldResume) else { return }
        // chỉ hồi nếu đang ở phiên voice
        if case .connected(let mic) = liveKitState.value {
            ensureVoiceAudioSessionActive()
            setMicrophone(enabled: mic == .speaking)   // re-publish mic
        }
    @unknown default: break
    }
}
```

### C. Xử lý reset hệ thống audio (hiếm nhưng làm câm vĩnh viễn tới khi restart)
```swift
NotificationCenter.default.addObserver(
    self, selector: #selector(handleMediaReset),
    name: AVAudioSession.mediaServicesWereResetNotification, object: nil)

@objc private func handleMediaReset() {
    logDebug(.error, "mediaServicesWereReset — rebuilding voice session")
    // an toàn nhất: disconnect() rồi yêu cầu reconnect như luồng background
    isDisconnectedDueToBackground = true
    disconnect()
    delegate?.liveKitRequestReconnect()
}
```

### D. Nếu log cho thấy mic KHÔNG publish (case 2 ở mục 2)
`performSetMicrophone` (`:508`) retry 3 lần rồi im. Bổ sung: khi cả 3 lần fail → `ensureVoiceAudioSessionActive()` rồi thử thêm 1 vòng; vẫn fail → báo `delegate` để hiện toast "Không truy cập được micro, thử lại" thay vì im lặng.

### E. Dọn mode `.measurement` rớt lại
Đảm bảo `AudioRecorderService` sau khi ghi âm xong **luôn** reset `mode` về `.default` (hoặc `setActive(false, .notifyOthersOnDeactivation)`), để vào voice không dính `.measurement`.

---

## 6. Ma trận verify (đều phải nói lại được + Agent nghe sau khi xảy ra)

| Case | Cách test |
|---|---|
| Background 10' → mở lại (bug gốc) | nói → agent transcript có |
| Cuộc gọi đến giữa buổi → cúp máy | nói tiếp → vẫn nhận |
| Gọi Siri rồi thoát | nói tiếp → vẫn nhận |
| Báo thức / hẹn giờ kêu | nói tiếp → vẫn nhận |
| Rút/cắm AirPods, bật/tắt Bluetooth | nói tiếp → vẫn nhận, đúng route |
| Mở YouTube phát tiếng rồi quay lại | nói tiếp → vẫn nhận |
| Vừa dùng chấm phát âm (AudioRecorder `.measurement`) → vào voice | âm lượng AI bình thường + mic nhận |

Với mỗi case: xem `docker logs` agent có dòng transcript/`user said` sau thao tác.

---

## 7. Chống regression / lưu ý

- **KHÔNG bỏ** việc `disconnect()` khi background (giữ thiết kế hiện tại) — chỉ **bổ sung** hardening audio session.
- Observer interruption/mediaReset đăng ký **app-lifetime** trong `LiveKitService` (singleton) — nhớ `removeObserver` nếu có teardown, tránh double-fire (tham chiếu cách `VideoView.swift:974` đang quản observer app-lifetime).
- Fix A có thể **xung đột** với AudioManager của SDK 2.13.0 → test kỹ; nếu SDK đã tự lo, chỉ cần B + C + E.
- Không đổi shape API/event nào — thuần client.

---

## 8. Phương án thay thế (cân nhắc, lớn hơn — không bắt buộc)

Thay vì **ngắt hẳn** room khi background rồi tạo Room mới khi foreground, có thể **không disconnect** mà dựa vào **auto-reconnect của LiveKit SDK** (SDK tự resume session + republish mic khi mạng/route trở lại). Cách này né hẳn vòng "teardown audio + dựng lại", nhưng là thay đổi thiết kế lifecycle lớn hơn → chỉ làm nếu B/C/E vẫn chưa dứt điểm.
