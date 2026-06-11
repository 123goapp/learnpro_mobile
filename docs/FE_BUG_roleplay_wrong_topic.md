# [FE BUG] RolePlay vào nhầm topic (lần đầu/hay xảy ra) — AI nói nội dung topic khác

> **Phạm vi:** Lỗi nằm ở **iOS (FE)** — quản lý kết nối LiveKit qua singleton dùng chung.
> Backend + Agent + Data đã được verify **ĐÚNG** (xem mục Bằng chứng). Tài liệu này để team FE sửa.
> Áp dụng cho **RolePlay bottom-bar** và **LearnPath Tab 3 RolePlay** (cả 2 dùng chung `LiveKitService.shared`).

---

## 1. Triệu chứng (người dùng thấy)
- Mở 1 chủ đề RolePlay (vd "Small Talk About the Weather") → màn chi tiết hiện **đúng** chủ đề,
  nhưng vào màn Live thì **AI chào/nói nội dung của topic KHÁC** (vd "I'm Sarah…" = "Meet Someone New").
- **Vẫn chat được và AI trả lời bình thường** (vì đang nói với agent của topic cũ — agent thật, còn sống).
- **Thoát ra vào lại** thì thường đúng. Hay xảy ra ở **lần đầu vào**.

---

## 2. Nguyên nhân gốc (đã xác định)
`LiveKitService.shared` là **SINGLETON dùng chung toàn app** (1 `room`, 1 `delegate`, 1 cặp `lastURL/lastToken`).
Khi chuyển sang topic mới, các sự kiện vòng đời của **ViewModel topic CŨ** và **ViewModel topic MỚI**
**đè lên nhau trên cùng 1 singleton**, trong khi `connect(token_mới)` là **bất đồng bộ** (phải gọi
backend lấy token trước). Hệ quả: `connect(token_mới)` **không "thắng" chắc chắn** → iOS **dính lại
phòng LiveKit của topic CŨ** (agent cũ vẫn sống vì agent đặt `close_on_disconnect=False`).

→ Agent của topic MỚI vẫn được backend dispatch nhưng **không có participant nào join**; còn user thì
nói chuyện với agent topic CŨ, và **lượt chat lưu nhầm dưới roleplayId của topic cũ**.

### Các điểm code liên quan
| Vai trò | File | Dòng | Ghi chú |
|---|---|---|---|
| Connect topic mới (ASYNC) | `RoleplayLiveViewModel.swift` | ~543 → ~817 (`loadData`) → ~969 (`loadRoleplayLiveKitToken`) → ~985 (`connect`) | fetch token rồi mới `connect()` |
| Set delegate singleton | `RoleplayLiveViewModel.swift` | ~285 | `LiveKitService.shared.delegate = self` (ghi đè delegate VM cũ) |
| Rời màn → disconnect | `RoleplayLiveViewModel.swift` | ~564–571 (`viewWillDisappear` → `disconnectLiveKit`), ~1595 | `LiveKitService.shared.disconnect()` |
| Hiện lại màn → reconnect | `RoleplayLiveViewModel.swift` | ~552–562 (`viewDidAppear`) | `LiveKitService.shared.reconnect()` |
| reconnect dùng token cũ | `LiveKitService.swift` | ~269–272 | dùng **`lastURL`/`lastToken`** của lần connect gần nhất |
| connect/disconnect core | `LiveKitService.swift` | ~188 (`connect`), ~275 (`disconnect`) | một `room` duy nhất, `sessionGeneration` guard |
| LearnPath Tab 3 (path 2) | `LessonDetailViewModel.swift` | ~3264 | cũng gọi `.getRoleplayLiveKitToken` + dùng `LiveKitService.shared` |

---

## 3. Bằng chứng (đã verify phía server — KHÔNG phải lỗi BE/agent)
Test thực tế (1 user), mỗi lần mở 1 topic:

1. **iOS gửi ĐÚNG id** — backend log:
   ```
   POST /token-livekit/generate-role-play  body={"userId":"…","lessonId":1113}  -> 201   (1113 = "Small Talk About the Weather")
   ```
2. **Backend tạo dispatch ĐÚNG**: `[LiveKitDispatch] created room=roleplay_room_… agent=roleplay-agent`.
3. **Agent topic 1113: KHÔNG có `Dispatch metadata`, KHÔNG history** → không participant nào join phòng 1113.
4. **Lượt chat của user lại được lưu dưới `roleplayId = 1110`** (topic mở TRƯỚC đó), không phải 1113.
   → iOS đang ở phòng của 1110, nói với agent 1110.
5. Các topic khác mở xen kẽ (1105, 1110, 1137, 1147, 1183) → agent chạy + lưu opening **đúng từng id**
   (vd 1107→"Welcome to Macy's", 1108→"you've reached Mark", 1183→"rent a scooter"). → Agent nạp đúng theo id nhận được.
6. Restart agent (xoá sạch state/phòng cũ) → **vẫn lỗi** → loại trừ nguyên nhân phía agent.

**Kết luận:** id đúng từ FE → backend đúng → agent đúng. Chỉ có **kết nối LiveKit phía iOS không chuyển
sang phòng của topic mới** khi switch topic.

---

## 4. Đề xuất sửa (FE)
1. **Ownership/generation guard cho phiên:** mỗi lần vào màn Live sinh 1 `sessionToken` (UUID); mọi lệnh
   `connect/disconnect/reconnect` gắn `sessionToken`. Callback & teardown của **VM CŨ**
   (`viewWillDisappear`, `deinit`, `reconnect`) phải **no-op nếu `sessionToken` ≠ phiên hiện tại** →
   VM cũ không bao giờ giết/đổi kết nối của VM mới.
2. **connect atomic + verify đúng phòng:** sau `connect(token_mới)`, kiểm tra `room.name == phòng trong token_mới`;
   `reconnect()` (`LiveKitService:269`) chỉ dùng `lastToken` nếu nó thuộc topic đang mở.
3. **Đúng thứ tự:** đảm bảo `disconnect()` của topic cũ chạy XONG trước `connect(token_mới)`
   (hoặc `connect` mới hủy mọi `disconnect/reconnect` đang chờ của phiên cũ).
4. **Reset UI:** khi vào màn Live mới, clear hội thoại cũ + hiện loading; **không hiển thị cache phiên trước**
   trong lúc chưa kết nối được agent topic mới.

---

## 5. Cách verify sau khi sửa
- Thêm log: in `room.name` lúc join LiveKit + `roleplayId` topic đang mở → **phải khớp**.
- Repro: mở topic A → back → mở topic B. Kiểm tra (server):
  - Agent log phòng B: có `Dispatch metadata lessonId=<B>` **VÀ** `Connected to room … (B)` **VÀ** có participant/turn.
  - DB `progress_roleplay_livekit`: lượt chat của phiên B lưu dưới **roleplayId = B** (không phải A).
- Mở liên tiếp 5 topic khác nhau → mỗi topic AI nói đúng nội dung topic đó ngay **lần đầu**.

---

*Soạn 2026-06-11 dựa trên điều tra end-to-end (FE id → backend token/dispatch → agent metadata/history → DB persist).*
