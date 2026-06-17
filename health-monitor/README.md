# LINAOI Health Monitor

Service giám sát độ ổn định của các backend service LINAOI và báo vào **Discord**.
Chạy trên VPS **Linaoi_Tracking**.

## Cơ chế

- **Mỗi 5 phút** (cấu hình được) gọi health-check tới toàn bộ service trong `services.yaml`.
- **Hệ thống ổn định:** chỉ gửi tin báo lúc **09:00** và **20:00** (giờ GMT+7).
- **Có lỗi:** một service phải **fail 2 lần liên tiếp** mới bị coi là lỗi (chống báo động giả).
  Khi đã xác nhận lỗi → gửi tin **mỗi 5 phút** cho tới khi hết lỗi.
- **Hết lỗi:** gửi **1 tin** "hệ thống đã hoạt động bình thường trở lại".
- Khi đang lỗi mà tới 9h/20h → **bỏ qua** tin ổn định.

## Service đang giám sát

**Liveness (5 phút/lần)** — ping `/health`, xác nhận process còn sống:

| Service | URL |
|---|---|
| Backend API | `https://api.linaoi.com/learn-pro/v1/health/ready` |
| Speech Service | `https://speech.linaoi.com/health` |
| Translate Service | `https://translate.linaoi.com/health` |
| LiveKit Server | `https://livekit.linaoi.com/` |
| Tracking Service | `http://localhost:5057/health` (cùng VPS) |

**Provider-check (30 phút/lần)** — probe trực tiếp bên thứ 3, bắt key chết / quota cạn / mất quyền model (read-only, ~free):

| Provider | Probe | Bắt được |
|---|---|---|
| OpenAI | `GET /v1/models` | Key chết (401), mất quyền `gpt-5-mini` (403) |
| ElevenLabs | `GET /v1/user/subscription` | Key chết (401), quota cạn (≥95%) |

> ⚠️ Liveness `/health` chỉ báo "process sống" — KHÔNG bắt được lỗi OpenAI/ElevenLabs.
> Provider-check mới là lớp bắt các lỗi bên thứ 3 đó. Cần `OPENAI_API_KEY` / `ELEVENLABS_API_KEY` trong `.env`.
>
> Thêm/bớt/sửa service: chỉ cần edit `services.yaml`, không đụng code.

## Mẫu tin nhắn Discord

**Ổn định (9h/20h):**
```
@everyone
[LearnPro] Check hoạt động hệ thống lúc: 09:00:00 — Tỷ lệ pass 5/5 ✅
- Service 1: Backend API | Trạng thái done
- Service 2: Speech Service | Trạng thái done
...
```

**Có lỗi (mỗi 5 phút):**
```
@everyone
[LearnPro] Check hoạt động hệ thống lúc: 14:35:02 — Tỷ lệ pass 4/5 ❌
- Service 1: Backend API | Trạng thái done
- Service 2: Speech Service | Trạng thái Error | HTTP 500
...
```

## Cài đặt nhanh (local test)

```bash
cd health-monitor
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env          # điền DISCORD_WEBHOOK_URL
.venv/bin/python -m app.main
```

## Deploy lên VPS Linaoi_Tracking

**Cách A — systemd (khuyến nghị):** xem hướng dẫn trong `deploy/linaoi-monitor.service`.

**Cách B — Docker:** xem `deploy/docker-compose.snippet.yml` (chạy chung network với
`tracking-service`; nhớ đổi URL tracking thành `http://tracking-service:5057/health`).

## Cấu hình (`.env`)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `DISCORD_WEBHOOK_URL` | (bắt buộc) | Webhook Discord |
| `CHECK_INTERVAL_SECONDS` | `300` | Chu kỳ check (giây) |
| `FAILURE_THRESHOLD` | `2` | Số lần fail liên tiếp mới báo |
| `DEFAULT_TIMEOUT` | `10` | Timeout mỗi request (giây) |
| `DAILY_HEALTHY_HOURS` | `9,20` | Giờ gửi tin ổn định |
| `TIMEZONE` | `Asia/Ho_Chi_Minh` | Múi giờ |
| `MENTION_EVERYONE` | `true` | Ping `@everyone` |
