# Agent Contract — linaoi-v3

Tài liệu ràng buộc giữa **Agent (LiveKit)** ↔ **Backend (NestJS)** ↔ **iOS FE**. Mọi thay đổi trong agent mới PHẢI tuân thủ contract này để FE không phải sửa code.

Nguồn gốc các fact dưới đây:
- iOS: `Learpro_product_mobile_V2/FE_mobile_IOS_Linaoi/LINAOI_IOS/`
- Backend: `Learpro_product_mobile_V2/learn-pro_backend/src/`
- Agent cũ (TS): `Learpro_product_mobile_V2/LearnPath/src/agent-worker.ts`
- Agent cũ (Py): `Learpro_product_mobile_V2/roleplay/agent.py`

---

## 1. Nguyên tắc additive-only

| Loại thay đổi | An toàn FE? |
|---|---|
| Thêm field optional vào HTTP response JSON | ✅ (Swift Codable mặc định bỏ qua unknown keys) |
| Đổi/xóa field đã có trong response model | ❌ KHÔNG |
| Thêm event type mới qua LiveKit data channel | ✅ (FE return nil ở default case) |
| Đổi/xóa/đổi shape event hiện có | ❌ KHÔNG |
| Thêm bảng/cột DB mới | ✅ |
| Đổi/xóa bảng/cột DB hiện có | ❌ KHÔNG |
| Thêm endpoint mới (vd. `/internal/*`) | ✅ |
| Đổi endpoint cũ | ❌ KHÔNG |

---

## 2. LiveKit data channel events (Agent → FE)

iOS parse JSON thủ công ở `LiveKitLessonEvent.swift`. Mọi event PHẢI khớp 1 trong các shape sau:

### 2.1. `lesson.completed`
Trigger: lesson hoàn tất tất cả step.
```json
{
  "type": "lesson.completed",
  "message": "<string mô tả tự do>"
}
```
FE action: hiện màn complete + coin reward.

### 2.2. `lesson.progress`
Trigger: sau mỗi step được hoàn thành (kể cả vocab item con).
```json
{
  "type": "lesson.progress",
  "completedSteps": <int, 1-based>,
  "totalSteps": <int>,
  "percent": <double, 0-100>,
  "progressId": <int | null>,
  "stepType": "greeting" | "vocabulary" | "conversation" | "blank" | "grammar" | null
}
```
**Ràng buộc**:
- `progressId` = primary key của row vừa INSERT vào `user_progress_learning_lesson_history` cho turn này.
- `progressId` chỉ non-null khi `stepType ∈ {vocabulary, blank, grammar}` (chỉ 3 step type này được chấm điểm — xem `LearningStepTypeEnum`).
- `stepType` còn các value `greeting | conversation` cho display, nhưng FE sẽ không gọi `/evaluation/learning` với 2 giá trị này.

### 2.3. `completed_tasks` (RolePlay)
Trigger: 1 task RolePlay được mark completed.
```json
{
  "type": "completed_tasks",
  "tasks": [<int>, <int>, ...]
}
```
Hoặc legacy fallback shape mà FE vẫn parse:
```json
{
  "taskIds": [<int>, ...]
}
```
**Ưu tiên dùng shape mới** (`type: "completed_tasks"`). `tasks` = array `taskOrder` (1, 2, 3...), không phải task ID.

### 2.4. `evaluation_message` — pronunciation result
Trigger: sau khi user nói xong câu English và Azure pronunciation trả kết quả.
```json
{
  "type": "evaluation_message",
  "message": {
    "type": "evaluation.result",
    "data": {
      "data": {
        "rawAssessmentResponse": {
          "scores": [
            {"key": "pron_score",     "score": <int 0-100>},
            {"key": "fluency_score",  "score": <int 0-100>},
            {"key": "prosody_score",  "score": <int 0-100>},
            {"key": "grammar_score",  "score": <int 0-100>},
            {"key": "comm_score",     "score": <int 0-100>}
          ]
        }
      }
    }
  }
}
```
**Ràng buộc**: 5 key trên là chuẩn FE parse. Thêm key khác không phá. Thiếu key → field tương ứng = 0 ở FE.

### 2.5. `evaluation_message` — skipped
Trigger: agent quyết định không chấm điểm (vd. user nói tiếng Việt).
```json
{
  "type": "evaluation_message",
  "message": {
    "type": "evaluation.skipped"
  }
}
```
FE action: ẩn score badge của message đó.

### 2.6. `agent.state` (silent)
FE return nil — có thể gửi nhưng FE bỏ qua. Dùng để debug/observability.

### 2.7. `first_user_message` (silent)
FE return nil. Dùng để mark turn đầu trong session.

---

## 3. LiveKit text streams (Agent → FE)

### 3.1. Topic `lk.transcription`
Dùng cho **cả** user transcript và AI response.

- **AI nói**: agent gọi `room.streamText(topic="lk.transcription")` → publish chunks. FE forward chunk vào `liveKitDidReceiveAIChunk(messageId, chunk, isNew)`.
- **User nói**: hệ thống STT publish lên cùng topic với `localParticipant.identity`. Attribute `lk.transcription_final="true"` được set khi đây là turn cuối.

### 3.2. Topic `lk.chat`
Declared nhưng iOS chưa subscribe. Có thể bỏ qua hoặc dùng cho debug.

---

## 4. stepType taxonomy

Backend (`step.entity.ts`):
```
enum StepType { greeting | vocabulary | conversation | blank | grammar }
```
Subset cho evaluation (`evaluation.const.ts`):
```
enum LearningStepTypeEnum { vocabulary | grammar | blank }
```

### Demo state-machine ↔ Production stepType mapping

| Demo step (linaoi-demo) | Production stepType emit ra event | Scoreable? |
|---|---|---|
| `lesson_intro` | `greeting` | No |
| `warmup` | `greeting` | No |
| `vocab_loop` | `vocabulary` | **Yes** |
| `grammar` | `grammar` | **Yes** |
| `fill_blank` | `blank` | **Yes** |
| `summary` | `conversation` | No |

**Quan trọng**: state-machine logic của demo (6 step) giữ nguyên. Chỉ rename label khi emit `lesson.progress.stepType`.

---

## 5. DB tables agent PHẢI ghi

### 5.1. `user_progress_history` (1 row / lesson session / user)
File: `learn-pro_backend/src/modules/history/entities/history-progress-learning.entity.ts`

Agent INSERT khi user bắt đầu lesson:
| Cột | Giá trị |
|---|---|
| userId | từ room metadata |
| lessonId | từ room metadata (lesson ID, không phải lessonBundleId) |
| nativeLanguage | từ profile (vi/en/...) |
| language | "en" (target) |
| stepCurrent | 0 → tăng theo bước |
| status | false → true khi xong |
| completionStatus | false → true khi xong |
| completedSteps | int |
| totalSteps | int |
| completionPercentage | int |

Agent UPDATE row này sau mỗi step.

### 5.2. `user_progress_learning_lesson_history` (n rows / lesson session)
Mỗi turn user/AI ⇒ 1 row.

| Cột | Mô tả |
|---|---|
| userProgressHistoryId | FK → `user_progress_history.id` |
| step | step number trong lesson |
| text | nội dung user nói / AI nói |
| userType | enum: `user` \| `ai` |
| isCorrect | true/false (chỉ cho user turn có chấm điểm) |
| aiFeedback | AI feedback text |
| evaluationHistoryId | FK → `evaluation_histories.id` (UUID) khi có pronunciation score |
| metadata | jsonb: `{ stepType, stepTitle, audioLink, suggestions, contextualFeedback, stepId, word }` |
| word | từ vựng đang luyện (nếu là vocab step) |
| voiceUrl | URL audio file user upload |
| sequence | thứ tự trong session |

**`id` của row này = `progressId` emit ra `lesson.progress` event.**

### 5.3. `evaluation_histories` (1 row / pronunciation eval)
File: `learn-pro_backend/src/modules/evaluation/entities/evalution-history.entity.ts`

Agent INSERT khi Azure trả kết quả pronunciation:
| Cột | Giá trị |
|---|---|
| user_id | userId |
| lesson_id | lessonId |
| step_type | `vocabulary` \| `grammar` \| `blank` (LearningStepTypeEnum, KHÔNG dùng greeting/conversation) |
| evaluation_type | `LEARNING` cho Tab 1, `ROLEPLAY` cho Tab 3 |
| mode | `SCRIPTED` (vocab/blank) hoặc `UNSCRIPTED` (conversation) |
| reference_text | câu mẫu mong đợi |
| recognized_text | câu user thật sự nói |
| pronunciation_score | float 0-100 |
| accuracy_score, fluency_score, completeness_score, prosody_score | float 0-100 |
| final_score | float 0-100 (overall) |
| raw_assessment_response | jsonb = raw Azure response (sẽ được FE đọc qua `evaluation_message` event) |
| evaluation_result | jsonb mở rộng (suggestions, skills...) |

### 5.4. `history_roleplay_livekit` (1 row / roleplay session / user)
Agent INSERT/UPSERT:
| Cột | Giá trị |
|---|---|
| userId | từ metadata |
| roleplayId | từ metadata |
| tasks | int[] = array taskOrder đã hoàn thành (vd. [1, 2]) |
| completionStatus | true khi tasks.length >= NUMBER_OF_TASKS (3) |
| completionPercentage | int |

### 5.5. `progress_roleplay_livekit` (n rows / roleplay session)
Mỗi turn:
| Cột | Giá trị |
|---|---|
| historyRoleplayId | FK |
| task | taskOrder hiện tại (1, 2, 3) |
| userType | `user` \| `ai` |
| text | nội dung |
| isCorrect | true/false |
| isImprove | true nếu AI đề xuất sửa câu |
| improved_sentence | câu user nên dùng (khi isImprove=true) |
| explanation | giải thích lý do |
| evaluationHistoryId | FK → evaluation_histories (UUID) nếu có chấm |
| sequence | thứ tự |

---

## 6. Endpoint contracts (FE → Backend) — KHÔNG ĐƯỢC ĐỔI

Trích các endpoint quan trọng cho 2 tính năng:

| Method | Path | Body/Query | Response |
|---|---|---|---|
| POST | `/learn-pro/v1/token-livekit/generate-learn-path` | `{userId, lessonId}` (lessonId = **lessonBundleId**) | `{token, roomName}` |
| POST | `/learn-pro/v1/token-livekit/generate-role-play` | `{userId, lessonId}` | `{token, roomName}` |
| GET | `/learn-pro/v1/learning?userId=...` | | `UnitResponse` (xem `UnitResponse.swift`) |
| GET | `/learn-pro/v1/learning/lesson/:id` | | full lesson detail |
| GET | `/learn-pro/v1/learning/detail/unit/:id` | | `{words[], speaks[]}` |
| GET | `/learn-pro/v1/lessons/detail?lessonBundleId=N` | | `LessonDetailResponse` (learning + speak + roleplay) |
| GET | `/learn-pro/v1/roleplay-livekit?userId=...` | | category list |
| GET | `/learn-pro/v1/roleplay-livekit/detail?lessonId=N` | | `{roleplay, tasks}` |
| POST | `/learn-pro/v1/evaluation/learning` | `{userId, lessonId, stepType, progressId}` | score |

---

## 7. Token endpoint → room metadata

Khi FE call `/token-livekit/generate-learn-path` với `{userId, lessonId=<lessonBundleId>}`:
- Backend resolve `lessonBundle.learningLessonId` → lesson thực
- Tạo LiveKit token với `metadata = JSON.stringify({userId, lessonId, lessonBundleId, nativeLanguage, ...})`
- Agent đọc `participant.metadata` (hoặc `room.metadata`) để biết user/lesson nào.

Agent mới phải đọc đúng schema metadata này.

---

## 8. Roleplay typeLearning dispatch

Field `roleplay.typeLearning ∈ {LEARNING, ROLEPLAY, CUSTOM}`:

| typeLearning | Use case | Agent profile |
|---|---|---|
| `LEARNING` | Tab 3 trong LearnPath flow | Coach scaffold (đọc vocab/grammar từ lesson_bundle parent) |
| `ROLEPLAY` | Tính năng RolePlay standalone | 3-task timer (theo demo `linaoi-roleplay`) |
| `CUSTOM` | User tự tạo scenario | Variant ROLEPLAY + on-the-fly LLM gen task nếu `tasks` rỗng |

Coin reward sau hoàn thành ([chat-roleplay-livekit.service.ts:52](../../Learpro_product_mobile_V2/learn-pro_backend/src/modules/chat-roleplay-livekit/services/chat-roleplay-livekit.service.ts:52)):
- LEARNING: không reward riêng (đã reward theo lesson)
- ROLEPLAY/CUSTOM: 30 coin

---

## 9. Additive DB schema (NEW — chỉ agent mới đọc)

### 9.1. Bảng `learning_content_curated`
Pre-gen content offline cho Tab 1.
```sql
CREATE TABLE learning_content_curated (
  id SERIAL PRIMARY KEY,
  lessonId INT NOT NULL REFERENCES learning_lesson(id) ON DELETE CASCADE,
  fillBlankQuestions JSONB,   -- [{sentence, blank, choices, correctIdx}]
  warmupScript JSONB,         -- {opening, prompts: [...]}
  vocabTeachingNotes JSONB,   -- {wordId: {note, exampleSentence}}
  grammarExamplesExtended JSONB, -- {grammarId: [examples]}
  createdAt TIMESTAMPTZ DEFAULT NOW(),
  updatedAt TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(lessonId)
);
```

### 9.2. Bảng `roleplay_curated`
Pre-gen content cho RolePlay loại B (typeLearning=ROLEPLAY).
```sql
CREATE TABLE roleplay_curated (
  id SERIAL PRIMARY KEY,
  roleplayId INT NOT NULL REFERENCES roleplay(id) ON DELETE CASCADE,
  taskHints JSONB,         -- {taskOrder: [hint1, hint2, ...]}
  openingVariants JSONB,   -- [variant1, variant2, ...]
  successCriteria JSONB,   -- {taskOrder: {keywords, intents}}
  createdAt TIMESTAMPTZ DEFAULT NOW(),
  updatedAt TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(roleplayId)
);
```

### 9.3. Cột `agentState` JSONB NULL
Thêm vào:
- `user_progress_history.agentState` — lưu LessonState để resume Tab 1
- `history_roleplay_livekit.agentState` — lưu RoleplayState để resume RolePlay

---

## 10. Internal endpoint (chỉ agent gọi)

Thêm controller `/learn-pro/v1/internal/agent-context` để agent fetch context đã merge sẵn (curated + raw):

```
GET /learn-pro/v1/internal/agent-context/learning/:lessonId
GET /learn-pro/v1/internal/agent-context/roleplay/:roleplayId
```
Bảo vệ bằng internal API key (env `INTERNAL_API_KEY`). FE không gọi endpoint này.

---

## 11. Checklist cho mỗi agent mới

- [ ] Đọc room metadata để lấy `userId`, `lessonId`/`roleplayId`, `nativeLanguage`
- [ ] Gọi internal endpoint để load lesson + curated content
- [ ] State machine init theo demo
- [ ] INSERT row `user_progress_history` ngay khi bắt đầu (Tab1) / `history_roleplay_livekit` (RolePlay)
- [ ] Mỗi turn user/AI → INSERT row `user_progress_learning_lesson_history` / `progress_roleplay_livekit`
- [ ] Mỗi step transition → emit `lesson.progress` với progressId từ row vừa INSERT
- [ ] Mỗi task complete (RolePlay) → emit `completed_tasks` + update `history_roleplay_livekit.tasks`
- [ ] Azure pronunciation eval → INSERT `evaluation_histories` row + emit `evaluation_message` với raw response
- [ ] Lesson complete → UPDATE `user_progress_history.completionStatus=true` + emit `lesson.completed`
- [ ] Periodic save `agentState` JSONB để resume được
- [ ] Lang gate (cld3/pycld3) trước khi gọi Azure — nếu không phải English thì emit `evaluation_message.skipped`
- [ ] Publish text qua LiveKit text stream topic `lk.transcription`

---

## 12. Resume flow

1. FE reconnect → call lại token endpoint với cùng userId + lessonId
2. Backend tạo token mới cho cùng room name (deterministic dựa trên userId+lessonId)
3. Agent join room → đọc `user_progress_history` theo userId+lessonId
4. Nếu có `agentState` JSONB → deserialize và resume state machine
5. Replay tóm tắt cho user: "Chúng ta đang ở step X, tiếp tục nhé"
6. Emit lại `lesson.progress` để FE đồng bộ UI

---

## 13. Versioning

Bumping shape của event hiện hữu = **breaking**. Nếu cần thêm field vào event hiện có, optional và FE tự ignore — an toàn.

Nếu agent cần emit info mới quan trọng, **thêm event type mới** thay vì sửa cũ.

---

End of contract.
