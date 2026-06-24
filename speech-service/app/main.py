"""FastAPI app — drop-in replacement for the legacy TTS proxy.

Serves the EXACT contract the iOS app already calls:

    POST /now/v1/ai-proxy/text-to-speech
    body  {"content": str, "voice": "alloy",
           "instructions": "Speak in a cheerful tone",
           "stream": false, "type": "openai"}
    resp  raw audio bytes (audio/mpeg, mp3) on HTTP 200

The ONLY behavioural change vs the legacy proxy: the route verifies the app's
EXISTING Bearer JWT (RS256, public key only) so we can rate-limit / log per
userId. Synthesis is performed by OpenAI's gpt-4o-mini-tts (honours `voice` +
`instructions`). The app's legacy HMAC headers (Key/TimeStamps/type) are still
sent but ignored — the JWT is the stronger check.

Response invariant the FE relies on:
  - On success the BODY is the raw audio bytes (NOT JSON). The app reads the
    bytes on any 2xx, writes a temp .mp3 and plays it via AVPlayer.
  - Errors return JSON {message, code, data:null} with the matching status so
    the app's `200...299` guard fails cleanly (it just logs + aborts playback).
"""

from __future__ import annotations

import logging

from fastapi import Depends, FastAPI, Header, Request, Response
from fastapi.responses import JSONResponse
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

from .auth import AuthError, verify_user_id
from .cache import AudioCache
from .config import Settings, load_settings
from .ratelimit import RateLimiter
from .synth import synthesize
from .token_usage import fire_token_usage
from .attest import ATTEST_SESSION_HEADER, verify_attest_session

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("speech.main")


# ---- Request model (lenient — mirror the legacy proxy) ----------------------

class SpeechRequest(BaseModel):
    # FE always sends `content`; the rest have the app's hardcoded defaults so a
    # malformed-but-close payload still synthesizes.
    content: str = ""
    voice: str = "alloy"
    instructions: str = "Speak in a cheerful tone"
    stream: bool = False
    type: str = "openai"


# ---- App factory ------------------------------------------------------------

def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or load_settings()
    app = FastAPI(title="linaoi text-to-speech", version="1.0.0")

    app.state.settings = cfg
    app.state.limiter = RateLimiter(cfg.rate_limit_requests, cfg.rate_limit_window_seconds)
    app.state.openai = AsyncOpenAI(api_key=cfg.openai_api_key)

    # Shared audio cache (Redis). Disabled when no host is configured (unit
    # tests) — the route then always hits the model, as before.
    app.state.cache = None
    if cfg.cache_enabled and cfg.redis_host:
        import redis.asyncio as aioredis

        rclient = aioredis.Redis(
            host=cfg.redis_host,
            port=cfg.redis_port,
            password=cfg.redis_password or None,
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        app.state.cache = AudioCache(rclient, cfg.model, cfg.cache_ttl_seconds)
        log.info("[speech] audio cache enabled (redis %s:%s, ttl=%ss)",
                 cfg.redis_host, cfg.redis_port, cfg.cache_ttl_seconds)

    @app.exception_handler(AuthError)
    async def _auth_handler(_req: Request, exc: AuthError) -> JSONResponse:
        return JSONResponse(
            status_code=401,
            content={"message": exc.message, "code": 401, "data": None},
        )

    def authed_user(request: Request, authorization: str | None = Header(default=None)) -> str:
        """Resolve the userId from the Bearer JWT (or a sentinel when auth off)."""
        if not cfg.require_auth:
            return "anonymous"
        return verify_user_id(authorization, cfg.jwt_public_key, cfg.jwt_algorithm)

    @app.get("/health")
    async def health() -> dict[str, object]:
        return {"status": "ok", "model": cfg.model}

    @app.post("/now/v1/ai-proxy/text-to-speech")
    async def text_to_speech(
        body: SpeechRequest,
        request: Request,
        user_id: str = Depends(authed_user),
    ) -> Response:
        text = (body.content or "").strip()

        # App Attest (phương án B): verify session-token CỤC BỘ (HMAC, 0 latency thêm).
        # MONITOR (log) cho tới khi ATTEST_ENFORCE=true; secret rỗng = skip (fail-open).
        if cfg.attest_session_secret and cfg.require_auth:
            ok, reason = verify_attest_session(
                request.headers.get(ATTEST_SESSION_HEADER), user_id, cfg.attest_session_secret,
            )
            if not ok:
                log.info("[ATTEST-SHADOW] speech user=%s reason=%s enforce=%s",
                         user_id[:8], reason, cfg.attest_enforce)
                if cfg.attest_enforce:
                    return JSONResponse(
                        status_code=401,
                        content={"message": "App attestation required", "code": 401, "data": None},
                    )

        # Per-user rate limit (abuse protection, not billing-grade).
        if not request.app.state.limiter.allow(user_id):
            return JSONResponse(
                status_code=429,
                content={"message": "Rate limit exceeded", "code": 429, "data": None},
            )

        # Empty input → 400 (nothing to synthesize).
        if not text:
            return JSONResponse(
                status_code=400,
                content={"message": "content is required", "code": 400, "data": None},
            )
        if len(text) > cfg.max_chars:
            return JSONResponse(
                status_code=400,
                content={
                    "message": f"content too long (max {cfg.max_chars} chars)",
                    "code": 400,
                    "data": None,
                },
            )

        voice = (body.voice or cfg.default_voice).strip() or cfg.default_voice
        instructions = body.instructions or ""
        fmt = cfg.response_format
        cache = request.app.state.cache

        # Cache hit → return the stored clip without a synthesis call.
        if cache is not None:
            cached = await cache.get(text, voice, fmt, instructions)
            if cached:
                log.info("[speech] user=%s cache-hit chars=%d voice=%s", user_id, len(text), voice)
                return Response(content=cached, media_type="audio/mpeg")

        # Token-usage telemetry (#3): recorded at SYNTH (only a cache-miss
        # reaches the synth call) so cache hits are never counted.
        def _usage_sink(char_count: int) -> None:
            fire_token_usage(cfg, {
                "feature": "speech",
                "kind": "tts",
                "userId": None if user_id == "anonymous" else user_id,
                "ttsModel": cfg.model,
                "ttsCharacters": char_count,
                "requestCount": 1,
            })

        try:
            audio = await synthesize(
                request.app.state.openai,
                model=cfg.model,
                voice=voice,
                text=text,
                instructions=instructions,
                response_format=fmt,
                timeout=cfg.openai_timeout,
                usage_sink=_usage_sink,
            )
        except Exception as e:  # noqa: BLE001 — any synth failure ⇒ 502
            log.error("[speech] synth failed user=%s: %s", user_id, e)
            return JSONResponse(
                status_code=502,
                content={"message": "TTS synthesis failed", "code": 502, "data": None},
            )

        if not audio:
            return JSONResponse(
                status_code=502,
                content={"message": "Empty audio from TTS", "code": 502, "data": None},
            )

        if cache is not None:
            await cache.set(text, voice, fmt, instructions, audio)

        log.info("[speech] user=%s chars=%d voice=%s bytes=%d", user_id, len(text), voice, len(audio))
        return Response(content=audio, media_type="audio/mpeg")

    return app


def get_app() -> FastAPI:
    """Factory entrypoint for uvicorn: `uvicorn app.main:get_app --factory`."""
    return create_app()
