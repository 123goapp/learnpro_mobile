# CLAUDE.md — Hướng dẫn làm việc cho dự án linaoi-v3 (Backend)

> File này được Claude Code đọc tự động mỗi phiên. **Đọc kỹ trước khi sửa bất kỳ code nào.**
> Mục tiêu: áp logic của bản demo vào product **mà không phá FE iOS** và **không để lỗi đã fix quay lại**.

---

## 0. NGUYÊN TẮC TỐI THƯỢNG (đọc trước mọi việc)

1. **FE-impact = 0.** App iOS (`FE_mobile_IOS_Linaoi`) KHÔNG được sửa code Swift. Mọi thay đổi backend phải tương thích ngược với FE hiện tại.
2. **Chỉ THÊM, không SỬA/XOÁ contract cũ.** Mở rộng backend được, nhưng API/DB/event đang chạy phải giữ nguyên shape.
3. **Lỗi đã fix không được tái phát.** Mỗi bug fix xong phải có "rào chắn" (test hoặc ghi chú) để không vô tình phá lại ở task sau.
4. **Khi nghi ngờ một thay đổi có thể ảnh hưởng FE hoặc code đã ổn → DỪNG và hỏi tôi trước, đừng tự refactor.**

Tài liệu contract đầy đủ: `docs/AGENT_CONTRACT.md`. Khi xung đột, **AGENT_CONTRACT.md là chân lý**, không phải trí nhớ của AI.

---

## 1. RÀNG BUỘC BẤT BIẾN — TUYỆT ĐỐI KHÔNG ĐỔI

Đây là các điểm FE iOS đang phụ thuộc. Đổi một trong các thứ này = làm vỡ app người dùng.

### 1.1 API public
- Mọi route `/learn-pro/v1/*` **giữ nguyên path, method, và shape response**.
- Được phép THÊM field mới vào response (Swift `Codable` tự bỏ qua field lạ).
- **KHÔNG** đổi tên field, **KHÔNG** đổi kiểu dữ liệu, **KHÔNG** xoá field, **KHÔNG** đổi cấu trúc lồng nhau của field cũ.

### 1.2 Database — chỉ migration additive
- Chỉ được **THÊM bảng** (vd: `learning_content_curated`, `roleplay_curated`) hoặc **THÊM cột** (vd: `agentState`).
- **KHÔNG** sửa/xoá/đổi tên bảng cũ, cột cũ.
- Cột thêm mới phải `nullable` hoặc có `default` để không vỡ dữ liệu cũ.

### 1.3 LiveKit events — giữ y nguyên 7 event shape
Không đổi tên event, không đổi cấu trúc payload của 7 event iOS đang parse:
- `lesson.completed`
- `lesson.progress`
- `completed_tasks`
- `evaluation_message` (cả 2 dạng)
- `agent.state`
- `first_user_message`

### 1.4 stepType taxonomy
- Map demo step → đúng 5 enum production: `greeting` / `vocabulary` / `conversation` / `blank` / `grammar`.
- Không thêm enum mới mà FE chưa biết xử lý.

### 1.5 Pronunciation event
- Giữ đúng shape lồng 3 cấp: `message.data.data.rawAssessmentResponse.scores[]`.

### 1.6 Internal endpoint
- `/learn-pro/v1/internal/agent-context/*` chỉ agent gọi, bảo vệ bằng header `X-Internal-Key`.
- iOS KHÔNG biết các route này → không bao giờ để lộ ra response của API public.

---

## 2. CÁCH ÁP LOGIC DEMO VÀO PRODUCT (cách làm đúng)

Mục tiêu: product **chạy theo logic mới của demo**, nhưng **vỏ ngoài (API/event/DB shape) giữ nguyên** cho FE.

Quy tắc chuyển đổi:
1. **Logic mới nằm bên trong, contract cũ nằm bên ngoài.** Thay đổi cách tính toán / xử lý bên trong service, nhưng input/output ở tầng controller và event giữ y như cũ.
2. **Adapter pattern khi cần.** Nếu demo trả dữ liệu khác shape → viết lớp map (adapter) chuyển về đúng shape FE đang chờ, đừng đổi shape ở đầu ra.
3. **Một lần một thứ.** Mỗi lần chỉ port MỘT phần logic demo (vd: chỉ phần chấm điểm). Chạy được, verify, commit, rồi mới sang phần kế.
4. **Trước khi port, ghi rõ:** "Phần này demo làm X, product hiện làm Y, tôi muốn product làm X nhưng giữ output shape Z." Nói rõ shape Z để AI không tự ý đổi.

---

## 3. CHỐNG REGRESSION — LỖI ĐÃ FIX KHÔNG QUAY LẠI

Đây là phần quan trọng nhất với quy trình "fix dần từng lỗi" của tôi.

### 3.1 Quy trình bắt buộc mỗi khi fix xong 1 bug
1. Fix bug.
2. **Viết test tái hiện đúng bug đó** (regression test). Test này phải FAIL trên code lỗi và PASS sau khi fix.
3. Chạy **toàn bộ** test suite, không chỉ test mới — để chắc chắn không phá chỗ khác.
4. `git commit` với message rõ ràng: `fix: <mô tả bug> + test`.
5. **Ghi 1 dòng vào mục §6 (BUG FIX LOG) bên dưới.**

### 3.2 Quy tắc cho AI khi làm task mới
- Trước khi sửa một file, kiểm tra xem nó có liên quan tới bug nào trong §6 không. Nếu có → **không đổi logic đó**, chỉ thêm xung quanh.
- KHÔNG "refactor cho gọn", KHÔNG "tối ưu giúp" những hàm đang chạy đúng, trừ khi tôi yêu cầu rõ ràng.
- Nếu bắt buộc phải đụng vào code đã fix bug → báo tôi trước, giải thích vì sao, và giữ regression test xanh.

### 3.3 Nếu test cũ bị fail sau thay đổi
- **DỪNG NGAY.** Không xoá test, không sửa test cho qua. Test fail nghĩa là vừa làm tái phát một bug cũ. Sửa code, không sửa test.

---

## 4. MỞ RỘNG BACKEND (khi cần thêm tính năng)

Được phép mở rộng, miễn là theo thứ tự ưu tiên này:
1. Thêm **module / service / endpoint mới** — không đụng cái cũ. Endpoint mới đặt ngoài tập route FE đang dùng, hoặc là internal.
2. Thêm **field/bảng/cột mới** (additive) — theo §1.2.
3. Nếu tính năng mới cần dữ liệu mới cho FE → **chỉ thêm field**, FE cũ vẫn chạy vì bỏ qua field lạ.
4. Mọi endpoint mới phải có: validation input, bảo vệ key nếu là internal, và test cơ bản.

Checklist khi thêm tính năng: *"Cái này có làm response cũ đổi shape không? Có buộc FE phải sửa không?"* — Nếu CÓ thì làm sai hướng, dừng lại.

---

## 5. WORKFLOW BẮT BUỘC CHO MỖI TASK

1. **Nhận task** → tóm tắt lại tôi đang muốn gì, và liệt kê những gì sẽ KHÔNG đụng tới.
2. **Khoanh vùng** → chỉ những file nào sẽ sửa. Báo tôi nếu phải đụng file ngoài vùng dự kiến.
3. **Sửa từng bước nhỏ**, mỗi bước hiển thị diff để tôi review trước khi sang bước kế.
4. **Verify** → chạy test + chạy thử (curl/health).
5. **Commit** khi xanh.
6. **Cập nhật §6** nếu vừa fix bug.

Không gộp nhiều thay đổi lớn vào 1 lần. Thay đổi nhỏ = dễ phát hiện regression.

---

## 6. BUG FIX LOG (changelog các lỗi đã fix — KHÔNG ĐỂ TÁI PHÁT)

> Mỗi khi fix xong 1 bug, thêm 1 dòng vào đây. AI phải đọc bảng này trước khi sửa code liên quan.

| Ngày | Bug (triệu chứng) | Nguyên nhân gốc | File/hàm liên quan | Test bảo vệ |
|------|-------------------|-----------------|--------------------|-------------|
| 2026-05-31 | iOS không hiện popup Restart/Continue cho lesson đang học dở | LATERAL `ORDER BY updatedAt DESC LIMIT 1` chọn row mới nhất; sau (complete → replay) có 2 row, row mới 0% được chọn → iOS đọc `learningProgress=0` → `hasProgress=false` → introduction popup | `learning.service.ts` — 3 LATERAL subqueries (user_progress_history / progress_speak / history_roleplay_livekit) | `learning.service.spec.ts` — 4 tests verify ORDER BY chứa `completionPercentage DESC NULLS LAST, updatedAt DESC` |
| 2026-05-31 | Tab1 LearnPath: progress bar đứng ở 91.7% khi học xong | `completed_step_count` không tính step SUMMARY khi `is_finished=True` | `lesson_engine.py:completed_step_count` | `tests/test_lesson_engine.py::test_percent_increases_monotonically_to_100` |
| 2026-05-31 | Tab1: AI nói tổng kết xong mới hiện màn Result thì màn Result hiện trước khi voice xong | `end_lesson` tool + auto-end fallback emit `lesson.completed` ngay khi LLM done generating (không đợi TTS playout) | `agent_main.py` end_lesson tool + conversation_item_added auto-end | `tests/test_agent_main_regression.py::test_end_lesson_tool_waits_for_playout` + `test_auto_end_fallback_waits_for_playout` |
| 2026-05-31 | Tab1: AI không tự nói khi vào học, phải nhấn mic | (1) `audio_track_ready.wait()` block 15-30s, (2) `session.say()` lazy-init output sink trên iOS, (3) `user_away_timeout=15` đóng session sớm | `agent_main.py:entrypoint` | `tests/test_agent_main_regression.py::test_no_audio_track_wait_blocking_entrypoint` + `test_kickoff_uses_generate_reply` + `test_user_away_timeout_is_long` |
| 2026-05-31 | Tab1: keyboard text hiện 2 bubble user trùng nhau | Agent republish text qua `lk.transcription` trong khi iOS đã render local trước khi gửi | `agent_main.py:_on_text_input` | `tests/test_agent_main_regression.py::test_keyboard_handler_does_not_republish_to_transcription` |
| 2026-05-31 | Tab1: voice STT ra Chinese/Arabic cho utterance ngắn | `language="en"` quá strict + thiếu bilingual prompt bias | `agent_main.py:STT config` | `tests/test_agent_main_regression.py::test_stt_language_pinned_for_consistency` |
| 2026-05-31 | Tab3 (RolePlay) còn dùng VoiceAssistant 0.12.x → manual paced text streaming gây ordering race + AEC issues giống Tab1 trước migrate | Chưa migrate sang 1.x | `agent-roleplay/agent_main.py` rewrite Agent+AgentSession+function_tool, port `UserAudioCapture` + Azure pipeline + timer watcher từ demo. Giữ 3-profile dispatch (LEARNING/ROLEPLAY/CUSTOM). | `agent-roleplay/tests/` — 27 tests: 8 engine state-machine + 5 event-shape + 14 source-pattern (end_roleplay wait_for_playout, sync_transcription, close_on_disconnect=False, no audio_track wait, generate_reply kickoff, user_away_timeout≥600, 3 profiles dispatched, timer watcher present, tools registered) |
| 2026-05-31 | `evaluation_histories` insert dùng `"createdAt"`/`"updatedAt"` (camelCase quoted) trong khi schema là `created_at`/`updated_at` snake_case → INSERT raise → score = 0 ở Result | SQL column case mismatch (port từ codebase TS quotedIdentifier) | `agent-roleplay/progress_persist.py:insert_evaluation_history` (đã fix tương tự cho agent-learnpath ở 2026-05-31 trước đó) | `tests/test_progress_persist_integration.py::test_insert_evaluation_history_succeeds_with_snake_case_columns` — chạy SQL thật, sẽ fail nếu ai revert column về camelCase |
| 2026-05-31 | RolePlay agent có thể tạo duplicate `history_roleplay_livekit` hoặc mất `agentState` khi user reset giữa session | get_or_create + reset-detection logic chưa cover edge case | `agent-roleplay/progress_persist.py:get_or_create_history` | `tests/test_progress_persist_integration.py` — 6 behavioral tests: dedupe + agentState JSONB round-trip + reset detection (clear agentState khi 0 children) + INSERT/UPDATE snake_case + user_type literal "user"/"ai" |
| 2026-05-31 | Tab1 Result screen: Grammar + Vocabulary score luôn = 0 | `buildLearningResult` đếm completed turns qua `INNER JOIN steps s ON s.id = h.step` + `h.isCorrect=true`. Agent Python set `h.step` = step counter (không phải FK) và không set `isCorrect` → join trả 0 rows. Trong khi agent ĐÃ ghi đúng vào `evaluation_histories` với step_type='vocabulary'/'blank' + final_score 30-95. | `backend/src/modules/lessons/services/lessons.service.ts:buildLearningResult` — đổi nguồn count từ `user_progress_learning_lesson_history JOIN steps` sang `evaluation_histories GROUP BY step_type WHERE final_score >= 70` | `lessons.service.spec.ts` 3 static tests (query dùng evalRepo + step_type filter, không có innerJoin Step / h.isCorrect / h.attemptNumber, response shape giữ skill grammar/vocabulary) + `lessons.service.score.integration.spec.ts` 5 behavioral tests (mixed attempts → đúng %, empty → 0, threshold 70 boundary, non-LEARNING excluded, other step_types không count) |
| 2026-05-31 | Tab1: AI không nói "Chào mừng quay lại" khi user mở lại lesson đang dở | Resume detection đúng (agentState non-null trong DB) NHƯNG kickoff instruction yếu — LLM tự rephrase ("Xin chào lại!", "Quay lại tiếp tục nhé"...) thay vì literal "Chào mừng quay lại!" | `agent-learnpath/agent_main.py` kickoff resume branch | `tests/test_agent_main_regression.py::test_resume_kickoff_mandates_welcome_back_phrase` (assert literal `"Chào mừng quay lại!"` + cấm chào lại từ đầu/giới thiệu bài) + `::test_kickoff_logs_resuming_flag` (log có `resuming=%s` để debug future) + `tests/test_progress_persist_integration.py` — 6 behavioral DB tests verify upstream: agentState round-trip JSONB lossless, reset detection clear khi 0 children, dedupe giữ row % cao, insert_evaluation_history snake_case columns, aggregation cho Result screen |
| 2026-05-31 | RolePlay tab (bottom bar, profile ROLEPLAY) — prompt đang paraphrase/terser so với demo, làm LLM dễ skip goodbye-first, emit `errors_json` sai shape, mất generosity rule cho A1/A2 | `profiles/scenario_roleplay.py` chỉ port một phần demo `roleplay_prompt.py`, paraphrase wording. Config default `gpt-4o-mini` + `alloy` thay vì demo `gpt-4o` + `nova` mà prompt đã tune trên đó | `agent-roleplay/profiles/scenario_roleplay.py` rewrite verbatim demo (giữ adapter v3: taskOrder/roleAI/roleLearner + curated openingVariants/taskHints/successCriteria) + `agent-roleplay/config.py` đẩy default lên `gpt-4o` + `nova` (ENV vẫn override) | `agent-roleplay/tests/test_scenario_roleplay_prompt.py` — 14 tests lock từng phrase: §SCENARIO v3 field names, §CRITICAL RULES verbatim, §TASKS render 3 task + example quoted, curated hints/criteria surface, §TASK DETECTION dùng đúng `completed_task_orders` (match tool signature), no grammar-correction mid-roleplay, §ENDING goodbye FIRST → end_roleplay → never-without warning (thứ tự xuất hiện), errors_json format example, opening line fallback + curated variant, anti-meta-commentary, no legacy terse wording (== GUIDING == đầy đủ "THE LEARNER") |
| 2026-06-01 | **RolePlay tab — hết thời gian, AI nói goodbye OK nhưng sau đó OUTPUT raw JSON args của `end_roleplay` dưới dạng text bubble** (\`\`\`json `{"highlights":[...], "comm_score":85,...}` \`\`\`). Tool không trigger → `lesson.completed` không emit → màn Result không hiện | LLM dưới time-wrap-up instruction đôi khi viết tool args như chat thay vì gọi structured function-call. Prompt cũ chỉ nói "call `end_roleplay`" mà không cấm hiển thị JSON. gpt-4o cũng có thể slip khi instruction tổng hợp quá phức tạp | 2 layer fix: **(A) Prompt** — `profiles/scenario_roleplay.py` + `profiles/lesson_roleplay.py` thêm section "CRITICAL — TOOL INVOCATION FORMAT" liệt kê ✗/✓ examples + STOP rule khi sắp gõ JSON. `agent_main.py:_time_watcher` instruction bổ sung "INVOKE the end_roleplay tool ... do NOT write the JSON arguments as text". **(B) Safety net** — module mới `end_roleplay_safety.py` với `looks_like_end_roleplay_json` (regex detect fenced+bare+truncated) + `extract_end_roleplay_payload` (best-effort parse, clamp scores, errors_json string/list, complete shape fallback). `agent_main.py` `_on_item` hook gọi `_force_end_from_text` khi detect → wait 1.5s cho TTS playout → `emit_lesson_completed`. Idempotent qua `roleplay_end_triggered` | `agent-roleplay/tests/test_end_roleplay_json_safety_net.py` 14 tests: 3 prompt locks (scenario+lesson contain CRITICAL section + anti-patterns; time-watcher instruction strengthened) + 6 detector cases (fenced fence / bare object / truncated stream → True; clean goodbye / single-score-mention / empty → False) + 5 extractor cases (parse fenced, fallback defaults, score-clamp 0-100, errors as list-not-string accepted, complete shape) |
| 2026-05-31 | **STT im lặng toàn cục** — user nói voice ở Tab 1 LearnPath / Tab 3 RolePlay / RolePlay tab đều không nhận, không có 1 dòng `[STT] user said:` nào trong 6h. Keyboard input vẫn OK | `livekit-plugins-openai 1.5.15` đổi default `use_realtime=False` → `STTCapabilities(streaming=False, interim_results=False)`. Với `gpt-4o-transcribe` qua HTTP non-streaming + agent-level Silero VAD, audio chunks không commit → STT không emit `user_input_transcribed`. Demo gốc dùng plugin bản cũ (1.4.x) nơi default khác | `agent-learnpath/agent_main.py` + `agent-roleplay/agent_main.py` — bổ sung `use_realtime=True` vào `openai.STT(...)`. Pin WSS Realtime endpoint (key đã verify access đến `gpt-4o-transcribe` qua `/v1/models`). Server-side VAD của Realtime API thay thế client-side Silero, tự commit chunks + emit interim+final | 2 lớp test ở CẢ 2 agent: (1) **Static** `test_agent_main_regression.py::test_stt_pins_use_realtime_true` — assert `use_realtime=True` trong source. (2) **Behavioral** `tests/test_stt_realtime_capabilities.py` — instantiate `openai.STT(...,use_realtime=True)` thật, assert `capabilities.streaming=True` + `capabilities.interim_results=True`, plus 1 sentinel test pin plugin default `False` (fail báo "good news" khi plugin upgrade flip). Skip ở local (no plugin); chạy trong container — 3 PASSED both agents |
| 2026-06-01 | **Tab1 LearnPath + RolePlay — bong bóng "User" ma**: hệ thống tự sinh nội dung user dù user không nói gì. iOS hiện bubble user chứa nguyên văn STT prompt ("This is a bilingual English lesson...") rồi LLM trả lời chính cái prompt của mình | Whisper/`gpt-4o-transcribe` coi `prompt=` (corpus bias) như SAMPLE chứ không phải instruction. Khi audio là silence / mic noise, model echo prompt ra như 1 final transcript. **Lần fix 1 (CHƯA ĐỦ — đặt sai tầng):** chèn filter vào handler `@session.on("user_input_transcribed")` — nhưng handler này chỉ là OBSERVER, fire SAU khi pipeline AgentSession đã (1) forward transcript lên room → iOS hiện bubble, và (2) commit turn → LLM tự trả lời. Nên bubble + reply VẪN còn (xác nhận qua ảnh 16:23 sau deploy). **Root cause thật:** phải chặn transcript echo TRƯỚC khi vào pipeline | **Fix thật — override `stt_node`:** tạo subclass `_FilteredAgent(Agent)` trong `agent-learnpath/agent_main.py` + `agent-roleplay/agent_main.py`, override `async def stt_node(self, audio, model_settings)` → wrap `Agent.default.stt_node(...)`, với mỗi SpeechEvent loại FINAL/INTERIM/PREFLIGHT_TRANSCRIPT có `is_likely_stt_hallucination(text)` thì `continue` (drop), còn lại `yield`. Dùng `agent = _FilteredAgent(...)` thay `Agent(...)`. `stt_node` là chokepoint DUY NHẤT mọi transcript đi qua trước cả frontend lẫn LLM → chặn được cả bubble, cả reply, cả persist. (Giữ luôn filter observer cũ làm defense-in-depth.) | `agent-{learnpath,roleplay}/tests/test_stt_hallucination_filter.py` — mỗi file 8 tests: filter drop full/partial echo + empty; KEEP real speech (no false positive); wiring lock observer; **stt_node lock**: `class _FilteredAgent(Agent)` tồn tại + `async def stt_node` gọi `is_likely_stt_hallucination(` + delegate `Agent.default.stt_node(self`, và entrypoint dùng `_FilteredAgent(` chứ KHÔNG dùng bare `Agent(`. Verify import OK + `_FilteredAgent` present trong image; full suite: learnpath 53 passed, roleplay 64 passed; cả 2 worker re-register sạch |
| 2026-06-01 | **Tiếng ồn môi trường (quạt, gõ phím, người nói xa) bị nhận diện thành tiếng người học** → STT commit turn rác, AI trả lời nhiễu. LiveKit Cloud BVC `noise_cancellation` KHÔNG dùng được vì ta self-host LiveKit (lỗi "LiveKit Cloud required for audio filters") | Hai lớp: (A) không có noise suppression in-process; (B) VAD Silero quá nhạy — `activation_threshold=0.7` + `min_speech_duration=0.3` cho phép burst ngắn/năng-lượng-thấp lọt vào như speech | Áp **A + C chồng tầng** ở CẢ 2 agent (`agent-{learnpath,roleplay}/agent_main.py` + `requirements.txt`): **(A) DTLN** — thêm `livekit-plugins-dtln` (ONNX, ~4MB model bundled, chạy local trong process, KHÔNG cần cloud); import có guard `try: from livekit.plugins import dtln; _DTLN_AVAILABLE=True` để module vẫn load nếu thiếu plugin; wire `noise_cancellation=dtln.noise_suppression() if _DTLN_AVAILABLE else None` vào `RoomInputOptions`. **(C) siết VAD** — `activation_threshold=0.7→0.75`, `min_speech_duration=0.3→0.4` (giữ `min_silence_duration=0.8`). Verify trong image built: `dtln` import OK + `_DTLN_AVAILABLE=True` + `noise_suppression()→DTLNNoiseSuppressor`; plugin "DTLN" v0.1.0 registered trong worker log, 2 worker register sạch không lỗi | `agent-{learnpath,roleplay}/tests/test_noise_handling.py` — mỗi file 5 tests: `test_dtln_in_requirements`, `test_dtln_import_is_guarded` (lock `from livekit.plugins import dtln` + `_DTLN_AVAILABLE`), `test_noise_cancellation_wired_into_room_input` (lock `noise_cancellation=dtln.noise_suppression()` xuất hiện SAU `RoomInputOptions(` — ordering check), `test_vad_activation_threshold_raised` (lock `0.75` có + `0.7,` cũ mất), `test_vad_min_speech_duration_raised` (lock `0.4` có + `0.3` cũ mất). Full suite trong image: learnpath 58 passed / roleplay 69 passed (+5 mỗi agent) |
| 2026-06-01 | **Tiếp theo dòng trên — người nói ở XA vẫn bị nhận thành tiếng người học + AI tự trả lời** (test on-device LearnPath Tab 1 sau khi deploy A+C). A+C KHÔNG đủ cho case này | (1) **DTLN chỉ khử tiếng ồn (non-speech)** — giọng người ở xa vẫn là "speech" nên lọt qua. (2) **VAD Silero siết (lớp C) gần như vô tác dụng** vì ta dùng `use_realtime=True` → việc commit transcript do **VAD server-side của OpenAI Realtime API** quyết định, không phải Silero. (3) Default server_vad của plugin `threshold=0.5` quá nhạy + không bật noise_reduction → giọng xa/nhỏ vẫn được commit | **Lớp D — chặn tại chính STT realtime** (`agent-{learnpath,roleplay}/agent_main.py` + `config.py`): thêm vào `openai.STT(...)` hai tham số plugin expose: **`noise_reduction_type="near_field"`** (báo OpenAI mic ở sát miệng → khử giọng/tiếng nền ở xa — stand-in self-hosted cho Cloud BVC) + **`turn_detection={"type":"server_vad","threshold":0.7,"prefix_padding_ms":300,"silence_duration_ms":600}`** (nâng gate 0.5→0.7, kéo dài silence 350→600ms để giọng xa/ngắn không commit). 3 giá trị ENV-overridable (`STT_NOISE_REDUCTION` / `STT_VAD_THRESHOLD` / `STT_VAD_SILENCE_MS`) → tune trên server bằng .env + restart, KHÔNG cần rebuild. Verify trong image: `STT` construct OK với `near_field` + threshold 0.7; 2 worker register sạch | `agent-{learnpath,roleplay}/tests/test_noise_handling.py` — +3 tests/agent (Layer D): `test_stt_uses_near_field_noise_reduction` (lock `noise_reduction_type=cfg.stt_noise_reduction` + default `"near_field"` trong config.py), `test_stt_server_vad_threshold_raised` (lock `turn_detection={` + `"type":"server_vad"` + `"threshold": cfg.stt_vad_threshold` + default 0.7 > plugin 0.5), `test_stt_vad_knobs_env_overridable` (lock 3 `os.environ.get(...)` trong config.py). Full suite trong image: learnpath 61 / roleplay 72 passed (+3 mỗi agent) |
| 2026-06-01 | **Tiếp theo Layer D — soi log on-device thấy giọng người ở xa làm Whisper echo nguyên DANH SÁCH VOCAB của prompt** (`'Hello, My name is, Nice to meet you, I am from, How are you'`) ra như lời người học → vẫn tạo bong bóng + AI trả lời. `is_likely_stt_hallucination` (pattern tĩnh) KHÔNG bắt được vì vocab động theo từng bài | Filter cũ chỉ match các cụm chỉ-dẫn cố định ("this is a bilingual english lesson"...), không match phần vocab/scenario động nằm trong `prompt=`. Whisper echo đúng đoạn vocab đó → lọt qua cả `stt_node` filter lẫn observer | **Làm filter biết prompt:** thêm `is_prompt_echo(text, prompt, min_words=6)` vào `stt_hallucination.py` (cả 2 agent) — normalize (lowercase, bỏ dấu câu, gộp space) rồi drop khi transcript là **đoạn ≥6 từ khớp nguyên văn (contiguous substring) trong prompt**. Ngưỡng 6 từ để KHÔNG drop nhầm câu ngắn hợp lệ có trong prompt ("Hello", "Nice to meet you" = ≤4 từ → giữ). Wire vào: (1) `_FilteredAgent.stt_node` (gán `agent._stt_prompt = stt_prompt` sau khi construct, đọc `getattr(self,"_stt_prompt",None)` trong node) + (2) observer `_on_user_transcribed`. ENV STT_VAD_THRESHOLD vẫn tăng được nếu giọng xa THẬT (không phải echo) còn lọt | `agent-{learnpath,roleplay}/tests/test_stt_hallucination_filter.py` — +6 tests/agent: drop verbatim vocab-list/scenario echo (bug thật), drop long instructional chunk; KEEP short legit speech có trong prompt (Hello / Nice to meet you / at the airport), KEEP câu dài không liên quan (no false positive), safe khi prompt=None/empty; +wiring lock `is_prompt_echo(txt,_prompt)` ở stt_node + `is_prompt_echo(text,stt_prompt)` ở observer + `agent._stt_prompt = stt_prompt`. Full suite trong image: learnpath 67 / roleplay 77 passed |
| 2026-06-01 | **Quyết định cuối (Option B) — bong bóng "User" ma vẫn còn cơ hội tái phát chừng nào còn gửi `prompt=` cho Whisper.** FreeTalk dùng prompt mẫu "Xin chào, bạn khỏe không? Hello, how are you today?" — chính là câu chào TỰ NHIÊN nên Whisper echo ra mà KHÔNG thể lọc bằng `is_prompt_echo` (sẽ drop nhầm người học thật khi họ chào đúng câu đó). LearnPath/RolePlay tương tự với prompt động | Nguồn gốc của mọi prompt-echo là **việc gửi `prompt=` (corpus bias)**. Whisper coi prompt như corpus mẫu và echo ra khi audio im lặng/xa/nhiễu. `is_prompt_echo` chỉ là rào chắn hạ nguồn + còn nguy hiểm khi prompt = câu nói tự nhiên | **Bỏ HẲN `prompt=` khỏi `openai.STT(...)` ở cả 3 agent** (learnpath/roleplay/freetalk) → Whisper không còn gì để echo, cả lớp lỗi biến mất tại gốc. Đồng thời **gỡ toàn bộ wiring `is_prompt_echo`** (import, `_stt_prompt`, nhánh trong `stt_node`, nhánh trong observer, biến `stt_prompt`) vì so khớp với prompt cũ sẽ drop nhầm người học thật. GIỮ `is_likely_stt_hallucination` (pattern tĩnh lịch sử) ở cả stt_node + observer. Far-field vẫn được chặn bởi near_field + server VAD 0.8 + DTLN (Layer A/D). Hàm thuần `is_prompt_echo` vẫn còn trong module + unit-test (không xoá test hợp lệ) nhưng KHÔNG wire vào pipeline | `agent-{learnpath,roleplay,freetalk}/tests/test_stt_hallucination_filter.py` — đổi wiring-lock sang khoá NGƯỢC: `test_agent_main_does_not_send_stt_prompt` (không có `prompt=` trong cửa sổ constructor `openai.STT(...)`), `test_agent_main_does_not_wire_prompt_echo` (`is_prompt_echo(`/`_stt_prompt`/`stt_prompt =` đều vắng), stt_node lock đảo `is_prompt_echo( not in node`, observer giữ `is_likely_stt_hallucination(text)`. FreeTalk thêm khoá prompt mẫu bị gỡ. Local: learnpath 15 / roleplay 14 / freetalk 19 filter tests passed + noise 8/8/7 |
| 2026-06-01 | **Freetalk — vào lại chủ đề đã trò chuyện thì màn hình hiện RỖNG tin nhắn** (trước đó nhắn nhiều) NHƯNG AI vẫn "chào mừng quay lại" + nhắc đúng lịch sử cũ → chứng tỏ context cho agent OK, chỉ FE không thấy message | `ConversationService.getMessages` (route FE `GET /freetalk/conversations/:id/messages`) **chỉ đọc Redis** (`getHistoriesFreetalk` → key `chat_history:<userId>:<convId>`). Nhưng agent-freetalk (Python worker) persist mỗi turn **THẲNG vào Postgres `progress_freetalk`** (`addMessage`), KHÔNG ghi Redis → Redis rỗng cho mọi conversation do agent tạo → `getMessages` trả `[]`. Trong khi `agent-context.getFreetalkContext` đọc Postgres trực tiếp nên AI vẫn có lịch sử. Đây cùng class với bug summary đã có fallback (comment §362-393 đã cảnh báo) nhưng `getMessages` chưa áp | **Thêm fallback Postgres vào `getMessages`** (`backend/.../services/histories-freetalk.service.ts`): khi Redis rỗng (`histories.length === 0`) → query `conversationRepository` (`progress_freetalk`) theo `historyId`, bỏ turn rỗng (`coalesce(trim(text),'')<>''`), lấy N mới nhất `sequence DESC` dưới `query.limit ?? 200` rồi re-sort ASC, map về đúng DTO shape (historyId/userType/text/sequence/createdAt) như nhánh Redis. Giữ nguyên Redis-first cho traffic live legacy → FE-impact=0, không sửa Swift, không đổi route shape | `backend/.../services/histories-freetalk.service.spec.ts` — 4 source-pattern tests (cùng convention `internal-freetalk.controller.spec.ts`): còn đọc Redis trước; có nhánh fallback Postgres (`histories.length > 0` guard + `conversationRepository` + `p.historyId = :id` + filter text rỗng); chronological `sequence DESC` + `.sort(` + tôn trọng `query.limit`; map đủ 5 field DTO. Chạy trong node:20-alpine container: 4/4 passed; `tsc --noEmit` sạch cho file đổi |
| 2026-06-01 | **Tiếp Option B — bỏ hẳn `prompt=` lại gây regression NHẬN DIỆN NGÔN NGỮ:** user test thấy câu NGẮN (cả tiếng Việt LẪN tiếng Anh) bị phiên âm sang ngôn ngữ/chữ viết bất kỳ ("I love music" → "Alaibub muzik", "Wielkiej." Ba Lan, "Elmo no ishiru" Nhật). Lạ là FE hiện sai nhưng AI vẫn hiểu — vì STT bắt đúng ÂM (phonetic faithful) chỉ sai NHÃN ngôn ngữ, LLM đọc xuyên được; FE hiển thị nguyên văn chuỗi méo. Câu DÀI vẫn đúng | Option B gỡ prompt → mất luôn "neo ngôn ngữ" mà prompt vô tình tạo ra. `detect_language=True` đứng một mình ĐOÁN BỪA ngôn ngữ trên audio ngắn/nhiễu (thiếu ngữ cảnh). Đây đúng là tradeoff đã cảnh báo. User là người học GLOBAL → KHÔNG được pin cứng vi+en (phá nhận diện cho học viên tiếng mẹ đẻ khác) | **Option 2 — neo về TIẾNG ANH (ngôn ngữ ĐÍCH phổ quát) bằng prompt = DANH SÁCH TỪ VỰNG:** gửi lại `prompt=stt_prompt` cho `openai.STT(...)` ở cả 3 agent, NHƯNG `stt_prompt` là list từ vựng tiếng Anh comma-separated ("English conversation practice vocabulary: hello, thanks, please, …") — KHÔNG phải câu chào/chỉ-dẫn. Neo `detect_language` về tiếng Anh cho câu ngắn (vẫn để câu dài tiếng bản ngữ rõ ràng được detect đúng). **Bật LẠI `is_prompt_echo`** (import + `agent._stt_prompt=stt_prompt` + nhánh trong `stt_node` + observer) để drop echo của prompt — AN TOÀN lần này vì list từ vựng không ai đọc nguyên văn (min_words=6 → lời thật không bao giờ khớp). Khác bug 2026-05-31 ở chỗ prompt cũ là CÂU CHÀO TỰ NHIÊN (người học nói thật) nên không lọc được; list từ vựng thì lọc được. Roleplay giữ `scenario_words` ĐỘC LẬP với prompt (tránh NameError tái phát + prompt tĩnh dễ test) | `agent-{learnpath,roleplay,freetalk}/tests/test_stt_hallucination_filter.py` — đảo wiring-lock LẠI: `test_agent_main_sends_english_anchor_prompt`/`test_live_stt_prompt_is_english_anchor` (có `prompt=stt_prompt` + "English conversation practice vocabulary" trong cửa sổ `openai.STT(`; câu chào/chỉ-dẫn cũ vắng), `test_agent_main_wires_prompt_echo` (`is_prompt_echo(`+`_stt_prompt` CÓ), stt_node lock `is_prompt_echo( in node`, observer `is_prompt_echo(text, stt_prompt) in`. Regression test mỗi agent cũng khoá prompt mới + is_prompt_echo. Local full suite: learnpath 68 / roleplay 79 / freetalk 69 passed |

---

## 7. CHECKLIST TRƯỚC KHI COI 1 TASK LÀ XONG

- [ ] API public không đổi shape (kiểm tra route `/learn-pro/v1/*`).
- [ ] 7 LiveKit event giữ nguyên payload.
- [ ] Migration chỉ additive (không sửa/xoá bảng cột cũ).
- [ ] FE iOS không cần sửa code Swift.
- [ ] Toàn bộ test suite PASS (cả test cũ).
- [ ] Bug vừa fix (nếu có) đã có regression test + ghi vào §6.
- [ ] Đã git commit.
- [ ] Không refactor ngoài phạm vi được yêu cầu.

---

## 8. LỆNH HAY DÙNG (tham khảo nhanh)

```bash
# Deploy toàn bộ
./deploy/deploy.sh all

# Chạy lại migration
./deploy/deploy.sh migrate

# Xem log agent
./deploy/deploy.sh logs agent-learnpath
./deploy/deploy.sh logs agent-roleplay

# Health check
curl http://localhost:3000/health
curl http://localhost:7880
```
