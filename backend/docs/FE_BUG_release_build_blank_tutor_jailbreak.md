# FE BUG — Release/TestFlight build: màn chọn Tutor RỖNG (debug OK)

**Ngày:** 2026-06-24 · **Phạm vi:** FE iOS (`LINAOI_IOS`) build **RELEASE / TestFlight** · **Backend-impact = 0** (backend đã chứng minh đúng)

---

## 1. Triệu chứng
- Build **debug-UAT** (→ PROD `api.linaoi.com`): onboarding chạy bình thường, màn chọn Tutor hiện đủ tutor. ✅
- Build **release / TestFlight** (→ PROD): màn chọn Tutor **RỖNG**, không hiện tutor nào. ❌
- Bản **App Store CŨ** (release, CHƯA có App Attest/jailbreak-guard) → PROD → **chạy OK**.

---

## 2. Backend đã loại trừ HOÀN TOÀN (đừng đào backend)
| Kiểm chứng | Kết quả |
|---|---|
| `GET /characters` nội bộ (localhost:3000) | 200, **20 items** (Ava FREE active) |
| `GET /characters` công khai qua Cloudflare (api.linaoi.com) | 200, **20 items**, `cf-cache=DYNAMIC` (không cache) |
| Data character PROD vs DEV (row Ava) | **IDENTICAL** (2147 bytes, 0 field khác) |
| App Attest backend | `ENFORCE=false` (monitor), register `verified=true`, **0 lỗi 401/403** |
| debug-UAT → PROD | **chạy OK** (cùng backend với release) |
| App Store cũ → PROD | **chạy OK** |

→ Cùng backend PROD + cùng data, **debug OK / release rỗng** ⇒ lỗi nằm ở **compile RELEASE của FE build MỚI**.

---

## 3. Root cause: jailbreak-guard `#if DEBUG` chặn mọi request ở Release

```swift
// EndPoint.swift:484 — MỌI route (trừ attest) đều cần device-integrity:
var requiresDeviceIntegrity: Bool {
    switch self {
    case .appAttestChallenge, .appAttestRegister: return false
    default: return true          // getCharacters, createSurvey, selectCharacter... ĐỀU true
    }
}

// JailbreakDetectionService.swift:19
var isJailbroken: Bool {
#if DEBUG || targetEnvironment(simulator)
    return false                  // DEBUG/Simulator: LUÔN false → request đi qua
#else
    ...jailbreak detection thật... // RELEASE/TestFlight: chạy thật → CÓ THỂ false-positive
#endif
}

// APIService.swift:335 — preparedRequest: chặn TRƯỚC khi gửi
if endPoint.requiresDeviceIntegrity, JailbreakDetectionService.shared.isJailbroken {
    throw APIError.deviceCompromised   // → bị catch + logDebug → KHÔNG có UI báo lỗi
}
```

- **DEBUG / Simulator:** `isJailbroken` ép cứng `false` → mọi request qua → tutor hiện.
- **RELEASE / TestFlight (máy thật):** chạy jailbreak detection thật. Nếu **false-positive** (máy không jailbreak nhưng bị nhận nhầm — rất hay gặp với detection kiểm tra file/URL-scheme/`fork()` trên thiết bị/TestFlight nhất định) → `isJailbroken=true` → **mọi request `requiresDeviceIntegrity` ném `deviceCompromised`** → bị **nuốt im lặng** (vd `ProfileSelectTutorViewModel.fetchTutors` catch chỉ `logDebug`) → màn Tutor rỗng (và thực ra mọi data sẽ rỗng).

⚠️ Lỗi bị **che** vì các nơi gọi (`fetchTutors`, `submitSurvey`, `preparedRequest`) catch lỗi rồi `logDebug` — không có popup/empty-state, nên nhìn như "màn rỗng" thay vì "thiết bị bị chặn".

(Phụ: `JailbreakDetectionService.isBeingDebuggedInRelease` cũng `#if DEBUG`=false / release=thật — nếu logic coi "debugged-in-release" là compromised thì chạy release từ Xcode cũng dính; nhưng TestFlight cũng rỗng ⇒ thủ phạm chính là `isJailbroken` false-positive.)

---

## 4. Cách FE verify + fix (gợi ý)

**Verify (nhanh):**
1. Build **Release** lên máy thật (hoặc TestFlight), mở **Console** (Xcode → Window → Devices and Simulators → Open Console / Console.app filter theo app) → reproduce màn Tutor → tìm log `deviceCompromised` / `Blocked API request from compromised device`.
2. Hoặc tạm thời surface lỗi: ở `fetchTutors`/`preparedRequest` đổi `logDebug` → hiện alert để thấy `APIError.deviceCompromised`.
3. In giá trị `JailbreakDetectionService.shared.isJailbroken` trên chính thiết bị test (release) → nếu `true` mà máy KHÔNG jailbreak ⇒ false-positive xác nhận.

**Fix (chọn 1):**
- **(khuyến nghị) KHÔNG hard-block theo jailbreak — chỉ LOG/telemetry** (giống App Attest đang monitor). Bỏ `throw APIError.deviceCompromised`, thay bằng ghi nhận. Bảo mật thật đã có App Attest (monitor→enforce sau) + JWT/IDOR backend.
- Hoặc **siết lại detection cho hết false-positive** (gỡ các check hay nhầm: tồn tại `/private/`, URL scheme `cydia://`, `fork()` test…) + test trên nhiều máy/TestFlight trước khi bật.
- Hoặc tối thiểu: **thêm empty-state/alert** khi request fail vì `deviceCompromised` (để không "rỗng im lặng") + cho phép tiếp tục.

**Đừng** để 1 guard release-only (jailbreak/anti-debug) chặn TOÀN BỘ API mà không có đường thoát + không surface lỗi — false-positive = chặn cả user thật.

---

## 5. Cho việc test NGAY (không chờ FE fix)
Dùng **build debug-UAT** (đã trỏ PROD `api.linaoi.com`, jailbreak-guard tắt) để test mọi luồng/fix trên data PROD. Bản release/TestFlight chờ FE sửa guard.
