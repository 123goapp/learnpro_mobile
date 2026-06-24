"""Environment configuration for the text-to-speech microservice.

This is a DROP-IN replacement for the legacy `aichat.nowtechai.com` TTS proxy
the iOS app calls to speak lesson text aloud. It serves the EXACT same contract:

    POST /now/v1/ai-proxy/text-to-speech
    body  {"content": str, "voice": "alloy",
           "instructions": "Speak in a cheerful tone",
           "stream": false, "type": "openai"}
    resp  raw audio bytes (audio/mpeg, mp3) on HTTP 200

Difference vs the legacy proxy: synthesis is done directly by OpenAI's TTS
(`gpt-4o-mini-tts`, which honours the `instructions` tone steer + `voice`), and
the route is protected by the app's EXISTING RS256 JWT — verified with the
PUBLIC key only (JWT_PUBLIC_KEY from .env), so no secret is held here and we can
rate-limit / log per userId (the token's `sub`). The iOS app already sends a
Bearer token on this route (and the legacy HMAC headers, which we ignore); the
only FE change is to repoint the base URL.
"""

from __future__ import annotations

import base64
import os
from dataclasses import dataclass


def _decode_pem(b64_or_pem: str) -> str:
    """Backend stores RS256 keys base64-encoded (then \\n-escaped). Mirror the
    backend's decode (`Buffer.from(key,'base64').toString('utf-8').replace`) so
    the SAME env value works here. If it already looks like a PEM, pass through.
    """
    if not b64_or_pem:
        return ""
    s = b64_or_pem.strip()
    if "BEGIN" in s and "KEY" in s:
        # Already a raw PEM (possibly with literal \n) — normalise escapes.
        return s.replace("\\n", "\n")
    try:
        decoded = base64.b64decode(s).decode("utf-8")
        return decoded.replace("\\n", "\n")
    except Exception:
        # Last resort: treat as-is.
        return s.replace("\\n", "\n")


@dataclass(frozen=True)
class Settings:
    openai_api_key: str
    jwt_public_key: str  # decoded PEM (RS256)
    # gpt-4o-mini-tts is the only OpenAI model that honours the `instructions`
    # tone steer the app sends ("Speak in a cheerful tone"). tts-1/tts-1-hd
    # ignore instructions — switch the env var if cost matters more than tone.
    model: str = "gpt-4o-mini-tts"
    default_voice: str = "alloy"
    response_format: str = "mp3"  # mp3 → app writes a temp .mp3 + AVPlayer.
    jwt_algorithm: str = "RS256"

    # Abuse limits. OpenAI's TTS input hard-limit is 4096 chars.
    max_chars: int = 4096
    # Per-user sliding-window rate limit.
    rate_limit_requests: int = 120
    rate_limit_window_seconds: int = 60

    # Auth can be disabled ONLY for local tests (never in prod/.env).
    require_auth: bool = True

    openai_timeout: float = 60.0
    port: int = 5056

    # Audio cache (Redis, shared across ALL users). The cache key is
    # model+voice+format+instructions+content — NO userId — because the audio is
    # identical no matter who asks, so user B reuses user A's clip without a
    # synthesis call. Lesson text is highly repeated → big win. When redis_host
    # is empty (e.g. unit tests) the cache is disabled and every request hits
    # the model, preserving the original behaviour.
    redis_host: str = ""
    redis_port: int = 6379
    redis_password: str = ""
    cache_enabled: bool = True
    cache_ttl_seconds: int = 2592000  # 30 days — lesson text is stable.

    # Token-usage telemetry (HANDOFF v3 #3) → backend internal endpoint.
    # No-op when either is empty (unit tests / not yet wired).
    internal_agent_key: str = ""
    backend_internal_url: str = ""

    # App Attest session-token (phương án B) — verify CỤC BỘ (HMAC, no backend hop)
    # token ngắn hạn do backend `POST /attest/session` cấp. Secret RIÊNG (HS256),
    # KHÔNG phải JWT auth (RS256). Rỗng = chưa bật (skip, fail-open). enforce=false
    # = MONITOR (chỉ log [ATTEST-SHADOW], không chặn).
    attest_session_secret: str = ""
    attest_enforce: bool = False


def load_settings() -> Settings:
    def req(k: str) -> str:
        v = os.environ.get(k)
        if not v:
            raise RuntimeError(f"Required env var missing: {k}")
        return v

    require_auth = os.environ.get("SPEECH_REQUIRE_AUTH", "true").lower() != "false"

    jwt_pub_raw = os.environ.get("JWT_PUBLIC_KEY", "")
    if require_auth and not jwt_pub_raw:
        raise RuntimeError("Required env var missing: JWT_PUBLIC_KEY")

    return Settings(
        openai_api_key=req("OPENAI_API_KEY"),
        jwt_public_key=_decode_pem(jwt_pub_raw),
        model=os.environ.get("SPEECH_TTS_MODEL", "gpt-4o-mini-tts"),
        default_voice=os.environ.get("SPEECH_DEFAULT_VOICE", "alloy"),
        response_format=os.environ.get("SPEECH_RESPONSE_FORMAT", "mp3"),
        max_chars=int(os.environ.get("SPEECH_MAX_CHARS", "4096")),
        rate_limit_requests=int(os.environ.get("SPEECH_RATE_LIMIT", "120")),
        rate_limit_window_seconds=int(os.environ.get("SPEECH_RATE_WINDOW", "60")),
        require_auth=require_auth,
        openai_timeout=float(os.environ.get("SPEECH_OPENAI_TIMEOUT", "60")),
        port=int(os.environ.get("PORT", "5056")),
        redis_host=os.environ.get("REDIS_HOST", ""),
        redis_port=int(os.environ.get("REDIS_PORT", "6379")),
        redis_password=os.environ.get("REDIS_PASSWORD", ""),
        cache_enabled=os.environ.get("SPEECH_CACHE_ENABLED", "true").lower() != "false",
        cache_ttl_seconds=int(os.environ.get("SPEECH_CACHE_TTL", "2592000")),
        internal_agent_key=os.environ.get("INTERNAL_AGENT_KEY", ""),
        backend_internal_url=os.environ.get("BACKEND_INTERNAL_URL", ""),
        attest_session_secret=os.environ.get("ATTEST_SESSION_SECRET", ""),
        attest_enforce=os.environ.get("ATTEST_ENFORCE", "false").lower() == "true",
    )
