# LINAOI Backend — Đánh giá kiến trúc & Lộ trình cải thiện

| Trường | Giá trị |
|---|---|
| Tài liệu | Architecture Review v1.0 |
| Ngày | 2026-05-30 |
| Tác giả | CTO review — gửi team Engineering + Leadership |
| Phạm vi | Backend NestJS, DB Postgres, Redis, LiveKit, Python agents, deployment infra |
| Mục đích | Đánh giá hiện trạng + lộ trình 12 tuần để đưa hệ thống lên production-grade |
| Status | Draft — chờ team review và ưu tiên |

---

## 0. Executive Summary (cho leadership)

Hệ thống LINAOI hiện đang ở giai đoạn **MVP đúng nghĩa** — đủ chạy demo, chứng minh product-market-fit, nhưng **chưa phải production-grade**.

**3 cảnh báo cần escalate ngay:**

1. **Không có backup database tự động** → một sự cố ổ đĩa = mất toàn bộ user data, lesson tiến độ, payment record. **Existential risk.**
2. **Chi phí OpenAI/Azure không có guardrails** → một bug retry-loop hoặc user abuse có thể tốn **$10.000+ trong 1 ngày**.
3. **Deploy thủ công qua SSH** → team mở rộng sẽ deploy đè lên nhau, downtime production và data corruption khó tránh.

**Đề xuất đầu tư trọng yếu trong 2 tháng tới:**
- 1 senior platform engineer full-time trong Q1
- Ngân sách managed cloud services (~$300–800/tháng cho DB managed + monitoring SaaS)
- Ngân sách compliance audit (nếu target user có trẻ em < 13 tuổi hoặc thị trường EU)

**Khi hệ thống sẵn sàng scale**: vượt 5.000 DAU hoặc 200 concurrent voice sessions, cần kích hoạt Phase 2-3 của lộ trình (xem §3).

---

## 1. Phân tích hiện trạng kiến trúc

### 1.1. Sơ đồ topology hiện tại

```
┌─────────────────────────────────────────────────────────────┐
│  iOS App (LINAOI_IOS)                                       │
│  - 80+ HTTP endpoints                                       │
│  - LiveKit SDK (WebRTC voice)                               │
└───────────┬─────────────────────────────────┬───────────────┘
            │ HTTP                            │ WebSocket + UDP
            ▼                                 ▼
┌──────────────────────────┐      ┌────────────────────────────┐
│  Server B (153)          │      │  Server A (138)            │
│  Linode VPS 7.3GB RAM    │      │  Linode VPS 7.3GB RAM      │
│                          │      │                            │
│  ┌────────────────────┐  │      │  ┌──────────────────────┐  │
│  │ Backend NestJS     │  │      │  │ LiveKit Server v1.7  │  │
│  │ (1 container)      │  │      │  │ (single node)        │  │
│  │ - Auth/JWT         │  │      │  │ - WS :7880           │  │
│  │ - 50+ feature      │  │      │  │ - TCP :7881          │  │
│  │   modules          │  │      │  │ - UDP 50000-50100    │  │
│  └─────────┬──────────┘  │      │  └──────────────────────┘  │
│            │             │      │                            │
│  ┌─────────▼──────────┐  │      └────────────────────────────┘
│  │ Postgres 16        │  │                  ▲
│  │ (single instance)  │  │                  │
│  │ 53 tables          │  │      ┌───────────┴─────────────┐
│  └────────────────────┘  │      │ Python Agents on Server B│
│                          │      │ - agent-learnpath        │
│  ┌────────────────────┐  │      │ - agent-roleplay         │
│  │ Redis 7            │  │      │ (LiveKit workers)        │
│  │ (single instance)  │  │      └──────────────────────────┘
│  └────────────────────┘  │
└──────────────────────────┘

External services: OpenAI, Azure Speech, Firebase Auth, Cloudflare R2
```

### 1.2. Điểm mạnh

| Khía cạnh | Đánh giá |
|---|---|
| **Stack hiện đại** | NestJS + TypeORM + Postgres 16 + Redis 7 + LiveKit — đều là choice chuẩn 2025–2026 |
| **Domain organization** | 50+ module phân theo feature (auth, learning, roleplay, freetalk, payment...) — boundaries rõ ràng |
| **Schema design** | Indexes khai báo chỉn chu, JSONB metadata cho flexibility, FK cascade hợp lý |
| **Caching strategy** | Redis dùng cho list cache (roleplay, learning units), pattern invalidation đã có |
| **Auth standard** | JWT RS256 (asymmetric), refresh token, Firebase social login |
| **Observability scaffolding** | Prometheus `/metrics` đã có, OpenTelemetry skeleton sẵn |
| **LiveKit chọn đúng** | Realtime voice qua WebRTC là choice phù hợp với use case AI tutor |

### 1.3. Điểm yếu / Rủi ro

| Loại | Vấn đề | Mức độ |
|---|---|---|
| **HA / SPOF** | 1 backend, 1 DB, 1 Redis, 1 LiveKit — mỗi service down = toàn app down | **Cao** |
| **DB foundation** | Migration story đứt gãy ở fresh deploy (phải SYNCHRONIZE để bootstrap, mark 9 migration cũ là "đã chạy") | **Cao** |
| **Backup** | Không có DB backup tự động | **Critical** |
| **Healthcheck độc** | `healthcheck.sh` từng chứa `kill -SIGTERM` khi fail → tự giết server. Đã fix, nhưng pattern này phản ánh **gap về ops review** | Trung bình |
| **Sync LLM call** | OpenAI / Azure gọi đồng bộ trong request path, không circuit breaker, không retry strategy | **Cao** |
| **Agent process model** | 1 Python process / agent type → crash 1 lần là cả lớp user mất voice. Không graceful degradation | Trung bình |
| **Logging** | Winston ghi file local → chỉ đọc được qua SSH | **Cao** (operational) |
| **Migration mismatch** | Migration cũ là data-migration (giả định bảng đã tồn tại) — không phải schema migration | Trung bình |
| **No CI/CD** | Deploy thủ công SSH + docker compose | **Cao** |
| **No staging** | Test trực tiếp production, không thể canary, không thể rollback nhanh | **Cao** |
| **Vendor lock** | OpenAI + Azure + Firebase + Cloudflare đều critical path; 1 vendor down = app down | Trung bình |
| **Plain HTTP demo** | Token leak, MITM khả thi | Tạm chấp nhận cho demo |
| **Throttler thấp** | Mặc định 120 req/60s, không phân biệt user / endpoint | **Cao** (cost) |
| **Concurrent sessions** | Backend single-process Node.js, event-loop block = mọi user lag | Trung bình |
| **Monolith 53 bảng** | Lesson, roleplay, user, payment cùng DB → khó decompose, khó audit compliance | Trung bình |

### 1.4. Sự cố thực tế quan sát được trong deploy

Trong quá trình deploy lên server demo, gặp **6 lỗi cấu hình** trong codebase:

1. `app.listen("3000")` không bind nếu thiếu `'0.0.0.0'` explicit → đã fix
2. `healthcheck.sh` hardcode port 5000 + `kill -SIGTERM $(pidof node)` → đã fix
3. Migration cũ là data migration, không thể chạy fresh → workaround SYNCHRONIZE
4. `DATABASE_*` vs `DB_*` env naming inconsistency
5. LiveKit `${VAR}` substitution không hoạt động trong YAML
6. iOS hard-code `wss://livekit-learnpro.linaoi.com` không kết nối được server mới

→ **Tín hiệu**: thiếu E2E test, thiếu deploy automation, thiếu config validation.

---

## 2. Risk matrix

| Rủi ro | Likelihood | Impact | Priority |
|---|---|---|---|
| DB data loss (không backup) | Med | **Catastrophic** | **P0** |
| LLM/Azure latency spike → cascading timeout | High | High | **P0** |
| Cost runaway từ OpenAI | High | Med | **P0** |
| Deploy gây regression production | High | High | **P0** |
| Security: DB credential plaintext trong .env | High | High | **P0** |
| LiveKit single-node crash | Low | High | P1 |
| Compliance audit fail (PII, voice data) | Med | High | P1 |
| Schema drift giữa môi trường | Med | Med | P1 |
| Single backend → event loop block | Med | Med | P1 |
| Vendor (OpenAI/Azure) sự cố | Med | High | P2 |

---

## 3. Lộ trình cải thiện — 5 phase / 12 tuần

### Phase 1 (Tuần 1-2): **Stop the bleeding** — Stability foundation

**Mục tiêu**: Ngủ ngon không lo mất data, biết khi nào sự cố trước khi user phàn nàn.

| Hạng mục | Deliverable | Effort | Owner |
|---|---|---|---|
| Migration foundation | Init schema migration đầy đủ (export từ SYNC hiện tại) + linear migration chain | 2-3 ngày | Platform |
| DB backup tự động | Daily `pg_dump` → R2/S3, retention 30 ngày, weekly restore drill | 1 ngày | Platform |
| Secrets management | Chuyển `.env` → Vault / Doppler / AWS Secrets Manager | 2 ngày | Platform + DevOps |
| Healthcheck pattern fix | Standardize: healthcheck **không bao giờ** kill process | 半 ngày | Backend |
| Centralized logging | Loki + Promtail (hoặc Datadog/CloudWatch) — correlated logs cross-service | 2 ngày | Platform |
| Alerting | Grafana + Alertmanager → Slack: DB down, 5xx > 1%, p95 > 1s, agent disconnect | 1 ngày | Platform |
| Runbook 5 incident types | "API down", "DB slow", "Agent crash", "LiveKit lockup", "Cost spike" | 1 ngày | All |
| Rate limiting per user + per feature | Throttler nâng cấp: cap OpenAI cost theo user | 2 ngày | Backend |

**Outcome**: 0 data loss, MTTD (Mean Time To Detect) sự cố < 5 phút.

### Phase 2 (Tuần 3-4): **Performance + Cost**

**Mục tiêu**: Latency p95 ổn định, chi phí AI vendor controllable.

| Hạng mục | Deliverable | Effort |
|---|---|---|
| Async job queue | BullMQ / Temporal — chuyển pronunciation eval, evaluation summary, coin reward sang queue | 3 ngày |
| LLM call hardening | Circuit breaker + timeout + retry với exponential backoff + cache theo prompt hash | 2-3 ngày |
| DB managed service | Migrate sang managed Postgres (Linode/RDS) — PITR + replica + auto-failover | 1 ngày + downtime window |
| PgBouncer | Connection pooling — giảm DB connection từ 100+ xuống <50 | 1 ngày |
| Cost monitoring dashboard | Per-feature OpenAI/Azure spend + budget alerts | 2 ngày |
| Cache hit ratio dashboard | Tune TTL theo data thực | 1 ngày |
| LiveKit cluster | 3-node LiveKit + Redis backplane | 2 ngày |

**Outcome**: latency p95 < 300ms, cost per active user track được, tránh runaway.

### Phase 3 (Tuần 5-8): **Scalability**

**Mục tiêu**: Sẵn sàng 50K DAU, 500 concurrent voice rooms.

| Hạng mục | Deliverable | Effort |
|---|---|---|
| Backend horizontal scale | 3+ backend container sau ALB; stateless | 3 ngày |
| Worker pool tách riêng | Background workers khác container API | 2 ngày |
| Agent autoscale | Mỗi LiveKit job spawn 1 worker; pool size động | 3 ngày |
| Read replica routing | TypeORM datasource routing — analytics query → replica | 2 ngày |
| DB partitioning | `user_progress_learning_lesson_history`, `progress_roleplay_livekit` partition theo `created_at` (monthly) | 3 ngày |
| API gateway | Kong / Tyk / Cloudflare — central rate limit, auth, observability | 3 ngày |
| Multi-region edge | Cloudflare Workers cho static + region routing | 1 tuần |

### Phase 4 (Tuần 9-12): **Operational Excellence**

**Mục tiêu**: Ship code nhanh, recover sự cố < 5 phút, ROI per feature rõ ràng.

| Hạng mục | Deliverable | Effort |
|---|---|---|
| CI/CD đầy đủ | GitHub Actions: lint + test + build + security scan + deploy staging → blue-green prod | 1 tuần |
| Staging env identical | Tách Linode 2 server riêng cho staging, sync schema từ prod (sanitized) | 1 tuần |
| E2E test suite | Playwright + LiveKit mock — test login → lesson → roleplay flow | 2 tuần |
| Feature flag | LaunchDarkly / Unleash — gate Tab 1 v2 agent, A/B test prompts | 1 tuần |
| Distributed tracing | OTel bật thật + Jaeger/Tempo — trace request từ iOS → API → agent → LiveKit | 3 ngày |
| Sentry error tracking | iOS + backend + agent — correlate user → backend error → agent crash | 2 ngày |
| Cost per user/feature | Báo cáo: 1 lesson tốn $0.X (OpenAI + Azure + LiveKit + infra) | 3 ngày |

### Phase 5 (Quarterly, ongoing): **Strategic Decomposition**

**Mục tiêu**: Sẵn sàng 1M user, B2B reselling, M&A due-diligence pass.

| Hạng mục | Mô tả |
|---|---|
| Auth service tách riêng | Microservice reusable cho multi-product, isolate Firebase dependency |
| Evaluation service tách | Mọi scoring (pronunciation, learning, speak, roleplay) → 1 service async — dễ swap Azure → AWS Transcribe/Google STT |
| Content service | Lesson/curated content tách — versioning, CDN-friendly |
| Realtime service | LiveKit + agent orchestration → service riêng |
| Core API monolith | Giữ — chứa business logic mỏng còn lại |
| Event bus | Kafka / Redpanda — replace cron + in-process events |
| Multi-tenancy | Schema-per-tenant hoặc row-level security |
| Disaster recovery | RPO < 1h, RTO < 30 min; chạy chaos drill hàng quý |

---

## 4. Quyết định chiến lược cần lãnh đạo

| Quyết định | Trade-off | Đề xuất |
|---|---|---|
| Self-host vs Managed cloud | Managed: nhanh, ổn, ~2x cost. Self-host: rẻ, gánh ops nặng | **Managed cho DB + queue**, self-host cho LiveKit (phù hợp Vietnam latency) |
| OpenAI vs self-host model | Self-host: latency tốt, cost cứng, không vendor lock. OpenAI: quality cao, cost biến đổi | **OpenAI cho năm đầu**, R&D self-host Llama 3 trong Q3 nếu DAU > 50K |
| Single region vs multi-region | Vietnam-only thì 1 region đủ. Global cần 3 region | **Singapore (chính) + US-East (DR)** — đủ phục vụ APAC + global VN diaspora |
| Build vs Buy pronunciation | Azure đang tốt; tự build cần ML team | **Azure** cho 2026; reassess 2027 nếu cost > $0.05/lesson |
| Compliance level | COPPA cho user < 13 khắt khe; GDPR cho EU; tốn 2-3 tháng làm đúng | **Quyết định target market trước**; nếu có trẻ em → COPPA bắt buộc |
| Open source agent prompt or kín | Open: community contribute. Kín: bảo mật IP | **Kín** — prompt là moat chính |

---

## 5. Quick Wins — làm trong 1 tuần nếu ngân sách hạn chế

Nếu chỉ có 5 ngày engineering, làm đúng **3 thứ** này:

| Việc | Effort | Lý do |
|---|---|---|
| **DB backup automation** | 1 ngày | 1 script + cron + R2 upload — ngừa existential risk |
| **Rate limit + cost cap OpenAI** | 1 ngày | Set hard budget, fail-fast khi user spam — ngừa $10K/ngày bill |
| **Sentry + Alerting Slack** | 半 ngày | Sự cố biết liền — MTTD từ ngày xuống phút |

3 cái này **không cần re-architecture**, **không cần team lớn**, ngừa **80% sự cố thực tế**.

---

## 6. Đề xuất budget & resourcing

### 6.1. Nhân sự (Q1 2026)

| Role | Allocation | Outcome |
|---|---|---|
| Senior Platform Engineer | 1 FTE, 3 tháng | Phase 1 + Phase 2 hoàn thành |
| Backend Engineer (existing) | 50% allocation | Hỗ trợ Phase 1, học pattern |
| iOS Engineer (existing) | 10% allocation | Cập nhật theo guide khi API/event đổi |
| DevOps Consultant | 4 ngày | Setup CI/CD initial + secrets vault |

### 6.2. Infrastructure cost (estimate / tháng)

| Mục | Hiện tại | Sau Phase 2 | Sau Phase 3 |
|---|---|---|---|
| Compute (Linode VPS) | $60 | $180 (3x backend) | $400 (autoscale + agents) |
| Managed Postgres | $0 | $150 (managed + replica) | $300 (multi-AZ) |
| Redis managed | $0 | $50 | $100 |
| LiveKit | $30 (Linode) | $30 | $200 (3-node cluster) |
| Cloudflare R2 | $5 | $20 | $50 |
| Monitoring (Grafana Cloud / Datadog) | $0 | $99 | $300 |
| Sentry | $0 | $26 | $80 |
| **Tổng infra** | **~$95** | **~$555** | **~$1.430** |
| OpenAI usage | tùy DAU | + ~$2-5 / DAU / tháng | + ~$1.5-3 / DAU (tối ưu) |
| Azure Speech | tùy DAU | + ~$0.5-1 / DAU | + ~$0.3-0.7 / DAU |

→ Ở 10K DAU, vendor cost dominante: **~$25K–$60K/tháng** chỉ riêng OpenAI + Azure. Phase 2 cost monitoring là không thể trì hoãn.

---

## 7. Tóm tắt action items

### Tuần này (Week 1)
- [ ] Approve Phase 1 budget + allocate 1 platform engineer
- [ ] Thực hiện 3 quick wins (DB backup + rate limit + Sentry)
- [ ] Schedule architecture review meeting với toàn engineering team

### Tháng này (Month 1)
- [ ] Hoàn tất Phase 1 (Stability foundation)
- [ ] Migrate DB sang managed service
- [ ] Setup staging environment

### Quý này (Q1 2026)
- [ ] Hoàn tất Phase 2 + Phase 3 phần đầu
- [ ] Quyết định Compliance scope (COPPA, GDPR)
- [ ] Quyết định Self-host vs Cloud + Multi-region strategy

### Năm này (2026)
- [ ] Hoàn tất Phase 4 (CI/CD + tracing + cost reporting)
- [ ] Bắt đầu Phase 5 (service decomposition) khi DAU > 20K hoặc team > 8 engineers
- [ ] Annual chaos drill + DR test

---

## 8. Phụ lục — Tài liệu liên quan

| Doc | Mô tả |
|---|---|
| [AGENT_CONTRACT.md](AGENT_CONTRACT.md) | Contract event giữa Agent — Backend — FE iOS |
| [FE_INTEGRATION_GUIDE.md](FE_INTEGRATION_GUIDE.md) | Hướng dẫn iOS tích hợp server demo |
| [README.md](../README.md) | Cấu trúc folder `linaoi-v3/` + cách deploy |
| `.env.example` | Template environment variables |

---

## 9. Glossary

| Term | Định nghĩa |
|---|---|
| SPOF | Single Point of Failure |
| HA | High Availability |
| DR | Disaster Recovery |
| RTO | Recovery Time Objective (thời gian recover sau sự cố) |
| RPO | Recovery Point Objective (lượng data tối đa có thể mất) |
| SLO | Service Level Objective (mục tiêu cam kết với user) |
| SLI | Service Level Indicator (metric đo SLO) |
| MTTD | Mean Time To Detect |
| MTTR | Mean Time To Recover |
| PITR | Point-In-Time Recovery (DB feature) |
| WSS | WebSocket Secure (TLS-encrypted WebSocket) |
| ICE | Interactive Connectivity Establishment (WebRTC NAT traversal) |
| PgBouncer | Postgres connection pooler |
| Circuit breaker | Pattern để fail fast khi downstream service unhealthy |
| Canary deploy | Triển khai dần code mới cho subset user trước khi rollout 100% |
| Blue-green deploy | Maintain 2 môi trường identical, switch traffic khi sẵn sàng |

---

**End of document.**

Phản hồi / câu hỏi gửi về channel `#eng-platform` hoặc CTO trực tiếp.
