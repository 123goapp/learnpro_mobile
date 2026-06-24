"""Environment configuration for the text-translate microservice.

This is a DROP-IN replacement for the legacy `translate-service.proxglobal.co`
text translator the iOS app calls to render English subtitles/UI in the
learner's native language. It serves the EXACT same contract:

    POST /now/v1/translate/free
    body  {"data": [str, ...], "targetLang": "vi", "sourceLang": "en"}
    resp  {"message", "code", "data": {"translatedList": [{"id", "content"}],
                                         "combinedText": null}}

Difference vs the legacy proxy: translation is done by OpenAI gpt-4o-mini, and
the endpoint is protected by the app's EXISTING JWT (RS256) — verified with the
backend's PUBLIC key only (no secret needed), so we can rate-limit/log per
userId (the token's `sub` claim). The iOS app already holds a Bearer token; the
only FE change is to send it on this route + repoint the base URL.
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
    # 2026-06-16: gpt-4o-mini → gpt-4.1-mini. ⚠️ runtime env TRANSLATE_MODEL
    # (docker-compose = gpt-4.1-nano) override default này.
    model: str = "gpt-4.1-mini"
    jwt_algorithm: str = "RS256"

    # Abuse limits.
    max_batch_items: int = 100
    max_total_chars: int = 20000
    # Per-user sliding-window rate limit.
    rate_limit_requests: int = 60
    rate_limit_window_seconds: int = 60

    # Auth can be disabled ONLY for local tests (never in prod/.env).
    require_auth: bool = True

    openai_timeout: float = 30.0
    port: int = 5055

    # Translation cache (Redis, shared across ALL users). The cache key is
    # model+src+tgt+text — NO userId — because a translation is identical no
    # matter who asks, so user B reuses user A's result without a model call.
    # When redis_host is empty (e.g. unit tests) the cache is simply disabled
    # and every request hits the model, preserving the original behaviour.
    redis_host: str = ""
    redis_port: int = 6379
    redis_password: str = ""
    cache_enabled: bool = True
    cache_ttl_seconds: int = 2592000  # 30 days — UI strings are stable.

    # Token-usage telemetry (HANDOFF v3 #2) → backend internal endpoint.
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

    require_auth = os.environ.get("TRANSLATE_REQUIRE_AUTH", "true").lower() != "false"

    jwt_pub_raw = os.environ.get("JWT_PUBLIC_KEY", "")
    if require_auth and not jwt_pub_raw:
        raise RuntimeError("Required env var missing: JWT_PUBLIC_KEY")

    return Settings(
        openai_api_key=req("OPENAI_API_KEY"),
        jwt_public_key=_decode_pem(jwt_pub_raw),
        model=os.environ.get("TRANSLATE_MODEL", "gpt-4.1-mini"),
        max_batch_items=int(os.environ.get("TRANSLATE_MAX_BATCH", "100")),
        max_total_chars=int(os.environ.get("TRANSLATE_MAX_CHARS", "20000")),
        rate_limit_requests=int(os.environ.get("TRANSLATE_RATE_LIMIT", "60")),
        rate_limit_window_seconds=int(os.environ.get("TRANSLATE_RATE_WINDOW", "60")),
        require_auth=require_auth,
        openai_timeout=float(os.environ.get("TRANSLATE_OPENAI_TIMEOUT", "30")),
        port=int(os.environ.get("PORT", "5055")),
        redis_host=os.environ.get("REDIS_HOST", ""),
        redis_port=int(os.environ.get("REDIS_PORT", "6379")),
        redis_password=os.environ.get("REDIS_PASSWORD", ""),
        cache_enabled=os.environ.get("TRANSLATE_CACHE_ENABLED", "true").lower() != "false",
        cache_ttl_seconds=int(os.environ.get("TRANSLATE_CACHE_TTL", "2592000")),
        internal_agent_key=os.environ.get("INTERNAL_AGENT_KEY", ""),
        backend_internal_url=os.environ.get("BACKEND_INTERNAL_URL", ""),
        attest_session_secret=os.environ.get("ATTEST_SESSION_SECRET", ""),
        attest_enforce=os.environ.get("ATTEST_ENFORCE", "false").lower() == "true",
    )
