"""Environment configuration for the tracking (telemetry) microservice.

The iOS app's `TrackingService` fires a fire-and-forget POST for EVERY backend
API call plus every STT/TTS/LLM/Azure latency event:

    POST /learn-pro/v1/tracking-server/tracking-api
    body  {"eventName", "service", "value", "method", "paymentStatus"}

The NestJS backend never implemented this route (only time-connect/time-response)
so every call 404s. This service answers it, persists the event to a DEDICATED
Postgres (isolated from the core app DB), and returns 200 immediately — the write
happens off the hot path via an in-memory batch buffer so high-frequency
telemetry never touches the core app's connection pool / event loop.

Auth: the app already sends its EXISTING Bearer JWT (RS256) on this route, so we
verify it with the backend's PUBLIC key (no secret held) to capture the userId
(`sub`). Verification is BEST-EFFORT by default (`TRACKING_REQUIRE_AUTH=false`):
an expired/missing token still yields a 200 with a null userId — telemetry must
never 401-spam or block the app. Set `TRACKING_REQUIRE_AUTH=true` to reject.
"""

from __future__ import annotations

import base64
import os
from dataclasses import dataclass


def _decode_pem(b64_or_pem: str) -> str:
    """Backend stores RS256 keys base64-encoded (then \\n-escaped). Mirror the
    backend's decode so the SAME env value works here. If it already looks like
    a PEM, pass through (normalising literal \\n escapes).
    """
    if not b64_or_pem:
        return ""
    s = b64_or_pem.strip()
    if "BEGIN" in s and "KEY" in s:
        return s.replace("\\n", "\n")
    try:
        decoded = base64.b64decode(s).decode("utf-8")
        return decoded.replace("\\n", "\n")
    except Exception:
        return s.replace("\\n", "\n")


@dataclass(frozen=True)
class Settings:
    # Dedicated Postgres DSN (asyncpg). Isolated from the core app DB so the
    # high write volume never contends with lessons/characters/users queries.
    database_url: str
    jwt_public_key: str = ""  # decoded PEM (RS256); empty allowed when auth off

    jwt_algorithm: str = "RS256"
    # Telemetry: verify the token if present to capture userId, but do NOT
    # reject when missing/invalid (avoid 401-spam). Flip to true to enforce.
    require_auth: bool = False

    # Optional admin key guarding the read-side (stats / export) endpoints.
    # When empty those endpoints are DISABLED (403) — ingestion still works.
    admin_key: str = ""

    # Default environment tag stamped on rows when the request carries no
    # X-Tracking-Env header. One tracking VPS can serve BOTH dev + prod: each
    # nginx edge sets X-Tracking-Env ('dev'/'prod'); this is the fallback.
    env_default: str = ""

    # Async batch buffer (write off the hot path).
    flush_max_rows: int = 200          # flush when this many rows are queued
    flush_interval_s: float = 2.0      # ...or at least this often
    queue_max: int = 20000             # backpressure cap; excess is dropped+logged

    # Input guards (defensive truncation — never reject telemetry on size).
    max_event_name_len: int = 200
    max_service_len: int = 200
    max_method_len: int = 100
    max_payment_status_len: int = 50

    port: int = 5057


def load_settings() -> Settings:
    def req(k: str) -> str:
        v = os.environ.get(k)
        if not v:
            raise RuntimeError(f"Required env var missing: {k}")
        return v

    require_auth = os.environ.get("TRACKING_REQUIRE_AUTH", "false").lower() == "true"

    jwt_pub_raw = os.environ.get("JWT_PUBLIC_KEY", "")
    if require_auth and not jwt_pub_raw:
        raise RuntimeError("Required env var missing: JWT_PUBLIC_KEY (TRACKING_REQUIRE_AUTH=true)")

    return Settings(
        database_url=req("TRACKING_DATABASE_URL"),
        jwt_public_key=_decode_pem(jwt_pub_raw),
        require_auth=require_auth,
        admin_key=os.environ.get("TRACKING_ADMIN_KEY", ""),
        env_default=os.environ.get("TRACKING_ENV", ""),
        flush_max_rows=int(os.environ.get("TRACKING_FLUSH_MAX_ROWS", "200")),
        flush_interval_s=float(os.environ.get("TRACKING_FLUSH_INTERVAL_S", "2.0")),
        queue_max=int(os.environ.get("TRACKING_QUEUE_MAX", "20000")),
        port=int(os.environ.get("PORT", "5057")),
    )
