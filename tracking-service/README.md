# tracking-service

Isolated telemetry ingestion for the iOS app's `TrackingService`.

The app fires a fire-and-forget POST for **every** backend API call plus every
STT/TTS/LLM/Azure latency event:

```
POST /learn-pro/v1/tracking-server/tracking-api
body  {"eventName","service","value","method","paymentStatus"}
```

The NestJS backend only ever implemented `tracking-server/time-connect` and
`time-response` — so `tracking-api` **404s** on every call (telemetry lost +
404 spam). This service answers it, persists each event to a **dedicated
Postgres** (isolated from the core app DB), and returns `200` immediately. The
write happens off the hot path via an in-memory batch buffer, so the core app's
connection pool / event loop is never touched by this high-frequency path.

## Why a separate service + separate DB

Writing every tracking event synchronously into the core app's Postgres would
contend for the app's connection pool, WAL, disk I/O, and autovacuum — risking
the latency of the *core* features (lessons / characters / users). Isolation
keeps that blast radius at zero. See CLAUDE.md §6 (2026-06-16) for the analysis.

Three design guarantees:
1. **`offer` never blocks** — if the buffer queue is full (DB slow/down) the row
   is dropped + counted, never stalling the request.
2. **Dedicated DB** — own instance/pool/volume, no contention with the app DB.
3. **Best-effort auth** — the app's existing RS256 Bearer is verified with the
   PUBLIC key to capture `userId`, but a missing/expired token still returns
   `200` with a null userId (telemetry must not 401-spam). Set
   `TRACKING_REQUIRE_AUTH=true` to enforce.

## Endpoints

| Method | Path | Notes |
|---|---|---|
| POST | `/learn-pro/v1/tracking-server/tracking-api` | ingest (public, best-effort auth) |
| GET  | `/learn-pro/v1/tracking-server/tracking-api/stats` | aggregates — `X-Admin-Key` |
| GET  | `/learn-pro/v1/tracking-server/tracking-api/export` | CSV — `X-Admin-Key` |
| GET  | `/health` | counters (accepted/dropped/flushed) |

`/stats` + `/export` are **disabled (403)** unless `TRACKING_ADMIN_KEY` is set.

## Env

| Var | Default | Meaning |
|---|---|---|
| `TRACKING_DATABASE_URL` | (required) | asyncpg DSN of the dedicated Postgres |
| `JWT_PUBLIC_KEY` | "" | backend RS256 public key (base64 or PEM) — capture userId |
| `TRACKING_REQUIRE_AUTH` | `false` | `true` → reject missing/invalid token (401) |
| `TRACKING_ADMIN_KEY` | "" | enable + protect `/stats` + `/export` |
| `TRACKING_ENV` | "" | fallback env tag when no `X-Tracking-Env` header |
| `TRACKING_FLUSH_MAX_ROWS` | `200` | flush when this many rows queued |
| `TRACKING_FLUSH_INTERVAL_S` | `2.0` | ...or at least this often |
| `TRACKING_QUEUE_MAX` | `20000` | backpressure cap (excess dropped + logged) |
| `PORT` | `5057` | listen port |

## Deployment: dedicated VPS (Linaoi_Tracking)

This service + its Postgres run on a **separate VPS** (`Linaoi_Tracking`), fully
isolated from the app stack — see `deploy/tracking-vps/docker-compose.yml`. The
SAME VPS serves **both DEV and PROD** telemetry: each environment's nginx edge
tags its traffic with an `X-Tracking-Env` header (`dev` / `prod`), stored in the
`env` column so the two are cleanly separable in `/stats` + `/export`.

## nginx routing (FE URL unchanged)

The app reaches this path through its main base URL (`API_DATA_URL`), the same
host that fronts the NestJS backend. Route ONLY the `tracking-api` prefix to the
tracking VPS; everything else — including `tracking-server/time-connect` /
`time-response` — stays on the backend. `^~` makes this prefix win over the
general location.

```nginx
# On EACH edge (DEV edge + PROD edge). MUST appear before the general
# `location /learn-pro/` (or `location /`) block.
location ^~ /learn-pro/v1/tracking-server/tracking-api {
    proxy_pass http://<TRACKING_VPS_IP>:5057;     # the Linaoi_Tracking VPS
    proxy_set_header Host               $host;
    proxy_set_header X-Real-IP          $remote_addr;
    proxy_set_header X-Forwarded-For    $proxy_add_x_forwarded_for;
    proxy_set_header Authorization      $http_authorization;   # keep the Bearer
    proxy_set_header X-Tracking-Env     prod;                  # 'dev' on the DEV edge
}
```

This also covers `.../tracking-api/stats` and `.../tracking-api/export` (both
live here). `tracking-server/time-connect` is a *different* prefix → untouched.

- **PROD (Server C):** `api.linaoi.com` is already fronted by nginx → add the
  block (with `X-Tracking-Env prod`) to that server config.
- **DEV:** add the block on whatever fronts the DEV `API_DATA_URL` with
  `X-Tracking-Env dev`. If DEV currently hits `…:3000` directly (no nginx),
  either stand up an nginx there, or for a quick test hit the VPS directly:
  `curl -H 'X-Tracking-Env: dev' http://<TRACKING_VPS_IP>:5057/learn-pro/v1/tracking-server/tracking-api`.
- ⚠️ **Firewall** `:5057` on the VPS to only the edge IP(s).

## Test

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt pytest httpx
PYTHONPATH=. pytest -q
```
