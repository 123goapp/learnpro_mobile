# linaoi-v3

Production-grade deployment package for LINAOI — đáp ứng yêu cầu **chất lượng demo** + **FE-impact = 0**.

Fork đầy đủ từ `Learpro_product_mobile_V2`, với:
- **Backend NestJS** (giữ nguyên 100% API public; chỉ THÊM module `agent-context` internal + 3 migration additive)
- **Tab 1 Learning** Python LiveKit agent — port từ `linaoi-demo` + adapt theo contract production
- **RolePlay** Python LiveKit agent — dispatch 3 profile (LEARNING / ROLEPLAY / CUSTOM)
- **Content pre-gen scripts** — sinh fill_blank / warmup / task hints offline để đảm bảo quality
- **docker-compose** orchestrate toàn bộ — 1 lệnh chạy

iOS FE (`FE_mobile_IOS_Linaoi`) **không cần sửa code** — xem [`docs/AGENT_CONTRACT.md`](docs/AGENT_CONTRACT.md) cho chi tiết ràng buộc.

---

## Cấu trúc

```
linaoi-v3/
├── backend/                NestJS — fork từ learn-pro_backend (đã add agent-context module + migrations)
├── agent-learnpath/        Python LiveKit agent cho Tab 1 Learning
├── agent-roleplay/         Python LiveKit agent cho RolePlay (3 profile)
├── scripts/pregen/         OpenAI pre-gen content scripts (offline 1 lần)
├── deploy/
│   ├── deploy.sh           Helper script (./deploy/deploy.sh all)
│   └── livekit.yaml        LiveKit server config
├── docs/
│   └── AGENT_CONTRACT.md   Reference: events/DB tables/stepType taxonomy
├── docker-compose.yml      Toàn bộ services: pg + redis + livekit + backend + 2 agents
├── .env.example            Template env — copy → .env
└── README.md
```

---

## Deploy nhanh

```bash
cd linaoi-v3
cp .env.example .env
# → mở .env, điền: DB_PASSWORD, JWT_PRIVATE_KEY/PUBLIC_KEY (base64),
#   INTERNAL_AGENT_KEY (random string), LIVEKIT_API_KEY/SECRET,
#   OPENAI_API_KEY, AZURE_SPEECH_KEY (optional), FIREBASE_SERVICE_ACCOUNT_BASE64

./deploy/deploy.sh all
```

Lệnh `all` sẽ:
1. Build 3 image (backend, agent-learnpath, agent-roleplay)
2. Start postgres + redis + livekit + backend + 2 agents
3. Chạy migration (gồm 3 migration additive mới)
4. Báo trạng thái services

Sau đó (optional, 1 lần) chạy pre-gen content để đạt quality demo:
```bash
./deploy/deploy.sh pregen
```

Tốn ~$5–20 OpenAI cho 233 lesson + N roleplay scenario.

---

## Verify

Sau khi deploy:

```bash
# Backend health
curl http://localhost:3000/health

# LiveKit health
curl http://localhost:7880

# Agent logs (Tab 1)
./deploy/deploy.sh logs agent-learnpath

# Agent logs (RolePlay)
./deploy/deploy.sh logs agent-roleplay
```

App iOS chỉ cần đổi `AppConstants.URLs.data` trỏ tới `http://<server-ip>:3000` — không cần sửa code Swift gì khác.

---

## Yêu cầu hệ thống

- Docker + Docker Compose v2
- 4GB RAM tối thiểu, 8GB khuyến nghị
- 10GB disk
- Linux/macOS host (Apple Silicon OK — backend image dùng `--platform=linux/amd64`)

---

## Cơ chế đảm bảo FE-impact = 0

Xem [`docs/AGENT_CONTRACT.md`](docs/AGENT_CONTRACT.md) cho contract đầy đủ. Tóm tắt:

1. **API public không đổi** — mọi route `/learn-pro/v1/*` giữ nguyên shape response (Swift `Codable` mặc định bỏ qua field mới).
2. **Migration additive** — chỉ THÊM bảng (`learning_content_curated`, `roleplay_curated`) + cột (`agentState`). Không sửa bảng/cột cũ.
3. **LiveKit events** giữ y nguyên 7 event shape iOS đang parse (`lesson.completed`, `lesson.progress`, `completed_tasks`, `evaluation_message` 2 dạng, `agent.state`, `first_user_message`).
4. **stepType taxonomy** map demo step → 5 enum production (`greeting`/`vocabulary`/`conversation`/`blank`/`grammar`).
5. **Internal endpoint** `/learn-pro/v1/internal/agent-context/*` chỉ agent gọi (bảo vệ bằng `X-Internal-Key`), iOS không biết.
6. **Pronunciation event** publish đúng shape lồng 3 cấp `message.data.data.rawAssessmentResponse.scores[]` mà iOS parse.

---

## Trouble-shooting

| Issue | Cause | Fix |
|---|---|---|
| `migration:run` fail | DB chưa lên kịp | Đợi 10s, chạy lại `./deploy/deploy.sh migrate` |
| Agent không nhận room | INTERNAL_AGENT_KEY không khớp backend/agent | Đảm bảo cùng 1 string trong `.env` |
| iOS không thấy progress event | `lesson.progress` mismatch shape | Check `docs/AGENT_CONTRACT.md` §2.2 + log agent |
| Pronunciation score = 0 | Azure key thiếu hoặc lang gate skip | Check log `agent.lang_gate` + Azure key |
| Pre-gen lỗi auth | `OPENAI_API_KEY` chưa set | Check `.env` |

---

## Roadmap

- [x] Phase 1: Audit FE-BE-Agent contract → reference doc
- [x] Phase 2: DB additive migration
- [x] Phase 3: Pre-gen content scripts
- [x] Phase 4: Tab 1 Learning Python agent
- [x] Phase 5: RolePlay Python agent (3 profile)
- [ ] Phase 6: E2E test với iOS sim (bạn chạy local sau khi deploy)
