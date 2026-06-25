# DR Runbook — Dựng lại Server C (PROD) khi mất ổ / mất server

> **Phạm vi:** Khôi phục **Server C = PROD backend + agents** (`69.10.46.10`, InterServer
> dedicated, No-RAID 1 ổ SSD) sau khi mất ổ/máy.
> **KHÔNG thuộc phạm vi:** Server A LiveKit (`69.164.245.138`) và VPS Tracking
> (`153.75.245.21`) — chạy độc lập, không bị ảnh hưởng khi Server C chết.
> ⚠️ Doc này **KHÔNG chứa giá trị secret** — chỉ liệt kê tên key + nơi lấy lại. An toàn để lưu trong repo.

---

## 0. RTO / RPO (kỳ vọng)
- **RPO (mất tối đa bao nhiêu data):** ≤ 24h — DB backup chạy daily 18:00 UTC → R2 (off-site). Tệ nhất mất phần data từ lần backup gần nhất tới lúc sập.
- **RTO (thời gian khôi phục):** ~**2-3 giờ** hands-on nếu đã pre-stage (Part A); cộng **thời gian provision máy** của InterServer (30' → có thể ~1 ngày nếu đặt máy mới).
- Phần compute/DB nhanh (~1h). Ăn thời gian là **chờ provision** + **lục secret** (Part A xoá bỏ phần này).

---

## PART A — PRE-STAGE (làm NGAY, định kỳ rà lại)

> Đây là phần quan trọng nhất. Làm xong Part A thì DR chỉ còn là chạy theo Part B.

### A1. Lưu secret OFF-SERVER (password manager / vault — KHÔNG để chỉ trên Server C)
Copy nguyên 2 file `.env` + rclone.conf + SSL cert vào vault. Cách nhanh nhất (chạy từ máy local của anh):
```bash
mkdir -p ~/linaoi-DR-vault && cd ~/linaoi-DR-vault
scp root@69.10.46.10:/root/linaoi-v3/.env                       ./env.root
scp root@69.10.46.10:/root/linaoi-v3/deploy/server-b-app/.env   ./env.compose
scp root@69.10.46.10:/root/.config/rclone/rclone.conf           ./rclone.conf
scp root@69.10.46.10:/etc/nginx/ssl/linaoi-origin.pem           ./linaoi-origin.pem
scp root@69.10.46.10:/etc/nginx/ssl/linaoi-origin.key           ./linaoi-origin.key
scp root@69.10.46.10:/etc/nginx/conf.d/linaoi-prod.conf         ./nginx-linaoi-prod.conf
```
→ Cho cả thư mục `~/linaoi-DR-vault` vào **password manager / encrypted vault** rồi **xoá local**. (Đừng commit vào git, đừng đẩy lên R2.)

### A2. Danh mục secret (kiểm: cái nào BẮT BUỘC lưu, cái nào tái tạo được)
| Secret (trong `.env`) | Nếu mất, lấy lại bằng | Phải lưu? |
|---|---|---|
| `OPENAI_API_KEY` | OpenAI dashboard (tạo key mới) | nên lưu (tránh đổi key) |
| `ELEVEN_API_KEY` / `ELEVENLABS_API_KEY` | ElevenLabs dashboard | nên lưu |
| `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY` / `JWT_SECRET` | Sinh cặp mới — **NHƯNG đổi key = mọi user phải đăng nhập lại** | **BẮT BUỘC lưu** |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | Firebase console (project `linaio-ios`) → service account JSON → base64 | nên lưu |
| `R2_ACCESS_KEY` / `R2_SECRET_KEY` / `R2_ENDPOINT` / `R2_BUCKET_NAME` / `DNS_RECORD_NAME` | Cloudflare R2 (token avatar) | nên lưu |
| R2 backup token (trong `rclone.conf`) | Cloudflare R2 (token bucket `linaoi-db-backups`) | **BẮT BUỘC** (cần để pull DB dump về) |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` (+ `LIVEKIT_TRANSLATE_*` nếu có) | **Phải KHỚP cấu hình LiveKit Server A** | **BẮT BUỘC lưu** |
| `INTERNAL_AGENT_KEY` (X-Internal-Key) | Sinh mới — phải đồng bộ backend + 5 agent + tracking | tái tạo được (đồng bộ) |
| `GUARD_ADMIN` (admin master key) | Sinh mới (`openssl rand -hex 32`) | tái tạo được |
| `ATTEST_SESSION_SECRET` | `openssl rand -hex 32` (recreate = attest token cũ hết hạn — OK vì đang monitor) | tái tạo được |
| `APP_ATTEST_TEAM_ID` / `_BUNDLE_ID` | Hằng số: `89P8DP3MSD` / `com.halogroup.aitutor` | đã biết |
| `APP_ATTEST_ROOT_CA_PEM` | Apple App Attest Root CA (public, tải lại từ Apple) | tái tạo được |
| `DATABASE_USERNAME/PASSWORD/NAME` | `admin` / chọn password mới / `learn_pro` (password tùy chọn, set lại đồng bộ compose) | tái tạo được |
| `REDIS_PASSWORD` (nếu có) | chọn mới đồng bộ | tái tạo được |
| SSL Origin cert `linaoi-origin.{pem,key}` | Cloudflare → SSL/TLS → Origin Server → tạo cert mới | tái tạo được |
| ⚠️ `OPENAI_MODEL` | **PHẢI để COMMENT trong `.env`** (set sẽ override per-agent model) | gotcha — giữ comment |

### A3. Verify backup ĐANG chạy (rà định kỳ)
```bash
ssh root@69.10.46.10 'tail -5 /root/backups/backup.log'   # phải có backup_ok + r2_ok mỗi ngày
ssh root@69.10.46.10 'rclone ls r2backup:linaoi-db-backups/db-backups/ --s3-no-check-bucket | tail'
```
→ Phải thấy dump mới nhất (`learn_pro_<ngày>.dump`) + dòng `r2_ok` trong log. Chi tiết cơ chế: memory `prod_db_backup.md`.

---

## PART B — DR REBUILD (khi Server C chết)

### B1. Provision máy mới / cài lại OS
- InterServer panel → reinstall **Ubuntu 24.04 LTS** trên dedicated (hoặc đặt máy mới). Ghi lại **IP mới** (nếu khác `69.10.46.10`).
- (Nếu đã mở ticket RAID-1 — xem `Tickets`/doc ticket — cân nhắc làm RAID lúc này để không lặp lại No-RAID.)

### B2. Cài dependencies (Ubuntu sạch)
```bash
apt-get update && apt-get install -y docker.io docker-compose-plugin rclone openssl nginx git
systemctl enable --now docker nginx
```

### B3. Đưa code lên server (từ local của anh — code KHÔNG ở git trên server)
```bash
# từ máy local, thư mục chứa linaoi-v3
rsync -az --exclude node_modules --exclude .git --exclude dist \
  "linaoi-v3/" root@<NEW_IP>:/root/linaoi-v3/
```

### B4. Khôi phục secret + config (từ vault Part A)
```bash
# từ local, đẩy lại từ vault
scp ~/linaoi-DR-vault/env.root      root@<NEW_IP>:/root/linaoi-v3/.env
scp ~/linaoi-DR-vault/env.compose   root@<NEW_IP>:/root/linaoi-v3/deploy/server-b-app/.env
ssh root@<NEW_IP> 'mkdir -p /root/.config/rclone'
scp ~/linaoi-DR-vault/rclone.conf   root@<NEW_IP>:/root/.config/rclone/rclone.conf
ssh root@<NEW_IP> 'chmod 600 /root/linaoi-v3/.env /root/linaoi-v3/deploy/server-b-app/.env /root/.config/rclone/rclone.conf'
```

### B5. Bring up Postgres + Redis TRƯỚC (để restore DB)
```bash
cd /root/linaoi-v3/deploy/server-b-app
docker compose up -d postgres redis
docker compose ps   # chờ postgres healthy
```

### B6. Pull DB dump mới nhất từ R2 + restore
```bash
DUMP=$(rclone lsf r2backup:linaoi-db-backups/db-backups/ --s3-no-check-bucket | sort | tail -1)
rclone copy "r2backup:linaoi-db-backups/db-backups/$DUMP" /root/backups/ --s3-no-check-bucket
# tạo DB (psql quản-lý cần -d postgres) rồi restore (admin user; vài warning ownership vô hại)
docker exec linaoi-postgres psql -U admin -d postgres -c "CREATE DATABASE learn_pro;"   # nếu chưa có
docker exec -i linaoi-postgres pg_restore -U admin -d learn_pro --no-owner < "/root/backups/$DUMP"
# verify row count
docker exec linaoi-postgres psql -U admin -d learn_pro -c "SELECT count(*) FROM users;"
```

### B7. Build + bring up TOÀN bộ stack
```bash
cd /root/linaoi-v3/deploy/server-b-app
docker compose build              # ~30-45' (backend + 2 service + 5 agent)
docker compose up -d              # backend :3000, translate :5055, speech :5056, 5 agent
docker compose ps                 # tất cả Up/healthy
```
⚠️ **Agent phải trỏ LiveKit Server A:** kiểm `.env` `LIVEKIT_URL=ws://69.164.245.138:7880`. Agent sẽ `registered` vào Server A.

### B8. nginx + SSL Origin cert
```bash
scp ~/linaoi-DR-vault/nginx-linaoi-prod.conf root@<NEW_IP>:/etc/nginx/conf.d/linaoi-prod.conf
ssh root@<NEW_IP> 'mkdir -p /etc/nginx/ssl'
scp ~/linaoi-DR-vault/linaoi-origin.pem root@<NEW_IP>:/etc/nginx/ssl/linaoi-origin.pem
scp ~/linaoi-DR-vault/linaoi-origin.key root@<NEW_IP>:/etc/nginx/ssl/linaoi-origin.key
ssh root@<NEW_IP> 'nginx -t && systemctl reload nginx'
```
(nginx route `api/translate/speech.linaoi.com` → 127.0.0.1:3000/5055/5056 + route tracking → `153.75.245.21:5057`.)

### B9. DNS (CHỈ khi IP đổi)
- Cloudflare → DNS → đổi A record **`api` / `translate` / `speech`.linaoi.com** → `<NEW_IP>` (giữ **proxied 🟠** + SSL **Full (strict)**).
- ⚠️ **`livekit.linaoi.com` KHÔNG đụng** (trỏ Server A, **DNS-only ⚪**).
- CF proxied → propagate gần như tức thì.

### B10. Re-enable backup cron
```bash
scp ~/linaoi-DR-vault/... # hoặc tái tạo theo prod_db_backup.md
ssh root@<NEW_IP> 'ls /etc/cron.d/linaoi-pg-backup && tail /root/backups/backup.log'
```
Nếu thiếu: dựng lại `/root/backups/pg_backup.sh` + `/root/backups/r2_upload.sh` + `/etc/cron.d/linaoi-pg-backup` theo memory `prod_db_backup.md`.

---

## PART C — VERIFY (user dùng được chưa)
- [ ] `curl https://api.linaoi.com/learn-pro/v1/health/ready` → 200 (`status:ok`, DB+Redis connected).
- [ ] `curl https://translate.linaoi.com/health` + `https://speech.linaoi.com/health` → ok.
- [ ] 5 agent `registered` trên Server A (log mỗi agent 0 traceback). LiveKit thử 1 phiên thật.
- [ ] DB: `SELECT count(*) FROM users;` khớp kỳ vọng (so với trước sập).
- [ ] App iOS thật: đăng nhập + vào 1 bài học voice (token-livekit → agent trả lời).
- [ ] Tracking route 200 (`POST api.linaoi.com/.../tracking-api`).
- [ ] Backup daily chạy lại (chờ tới 18:00 UTC hoặc chạy tay `pg_backup.sh` 1 lần).

---

## PART D — GOTCHA (đọc trước khi làm)
- **Compose project = `server-b-app`** (`deploy/server-b-app/docker-compose.yml`). Chạy đúng thư mục đó, đừng chạy từ root repo (sẽ tạo project rác).
- **Agent DEV vs PROD:** Server C agent phải đăng ký **Server A** (`ws://69.164.245.138:7880`), KHÔNG phải Server D DEV. 2 cụm cùng `agent_name` vào cùng LiveKit = tranh job → chập chờn.
- **`OPENAI_MODEL` trong `.env` để COMMENT** (set sẽ override model per-agent).
- **JWT key parsing:** key lưu base64 → backend decode `Buffer.from(JWT_PRIVATE_KEY,'base64')`. Giữ nguyên format trong `.env`.
- **R2 backup token scope-theo-bucket:** rclone cần `--s3-no-check-bucket`; tin size-match, bỏ qua warning `NotImplemented` (xem `prod_db_backup.md`).
- **pg_restore warning ownership/role** vô hại (dùng `--no-owner`); data vẫn restore đủ.
- **App Attest** giữ `ENFORCE=false` (monitor) cho tới khi bản app live store (memory `appattest_enforce_pending_store.md`).
- Liên quan: memory `prod_db_backup.md` (cơ chế backup), `prod_deploy_update_playbook.md` (thứ tự deploy), `prod_infra_linaoi.md` (PROD = xin phép từng lần).

---

## Tóm tắt 1 dòng
**DATA đã off-site (R2). Để RTO ~vài giờ thay vì cả ngày: làm Part A NGAY (lưu `.env`+rclone.conf+SSL cert vào vault) — phần còn lại chỉ là chạy Part B theo thứ tự.**
