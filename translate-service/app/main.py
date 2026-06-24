"""FastAPI app — drop-in replacement for the legacy text-translate proxy.

Serves the EXACT contract the iOS app already calls:

    POST /now/v1/translate/free
    body  {"data": [str, ...], "targetLang": "vi", "sourceLang": "en"}
    resp  {"message", "code", "data": {"translatedList": [{"id", "content"}],
                                         "combinedText": null}}

The ONLY behavioural change vs the legacy proxy: the route now verifies the
app's EXISTING Bearer JWT (RS256, public key only) so we can rate-limit / log
per userId. Translation is performed by OpenAI gpt-4o-mini.

Response invariants the FE relies on:
  - `translatedList` length == input `data` length, SAME order (FE matches by
    index). `id` is the input index; `content` is the translation.
  - Empty / whitespace inputs map to "".
  - On model failure each non-empty input degrades to its ORIGINAL text.
"""

from __future__ import annotations

import logging

from fastapi import Depends, FastAPI, Header, Request
from fastapi.responses import JSONResponse
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

from .auth import AuthError, verify_user_id
from .cache import TranslationCache
from .config import Settings, load_settings
from .ratelimit import RateLimiter
from .token_usage import fire_token_usage
from .translator import translate_batch
from .attest import ATTEST_SESSION_HEADER, verify_attest_session

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("translate.main")


# ---- Request / response models (lenient — mirror the legacy proxy) ----------

class TranslateRequest(BaseModel):
    # FE always sends `data`; keep targetLang/sourceLang optional with sane
    # defaults so a malformed-but-close payload still translates.
    data: list[str] = Field(default_factory=list)
    targetLang: str = "vi"
    sourceLang: str = "en"


class TranslatedItem(BaseModel):
    id: int
    content: str


class TranslateData(BaseModel):
    translatedList: list[TranslatedItem]
    combinedText: str | None = None


class TranslateResponse(BaseModel):
    message: str
    code: int
    data: TranslateData


# ---- App factory ------------------------------------------------------------

def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or load_settings()
    app = FastAPI(title="linaoi text-translate", version="1.0.0")

    app.state.settings = cfg
    app.state.limiter = RateLimiter(cfg.rate_limit_requests, cfg.rate_limit_window_seconds)
    app.state.openai = AsyncOpenAI(api_key=cfg.openai_api_key)

    # Shared translation cache (Redis). Disabled when no host is configured
    # (unit tests) — the route then always hits the model, as before.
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
        app.state.cache = TranslationCache(rclient, cfg.model, cfg.cache_ttl_seconds)
        log.info("[translate] translation cache enabled (redis %s:%s, ttl=%ss)",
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

    @app.post("/now/v1/translate/free")
    async def translate_free(
        body: TranslateRequest,
        request: Request,
        user_id: str = Depends(authed_user),
    ) -> JSONResponse:
        texts = body.data or []

        # App Attest (phương án B): verify session-token CỤC BỘ (HMAC, 0 latency thêm).
        # MONITOR (log) cho tới khi ATTEST_ENFORCE=true; secret rỗng = skip (fail-open).
        if cfg.attest_session_secret and cfg.require_auth:
            ok, reason = verify_attest_session(
                request.headers.get(ATTEST_SESSION_HEADER), user_id, cfg.attest_session_secret,
            )
            if not ok:
                log.info("[ATTEST-SHADOW] translate user=%s reason=%s enforce=%s",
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

        # Batch-size / total-chars guards → 400 (never silently truncate).
        if len(texts) > cfg.max_batch_items:
            return JSONResponse(
                status_code=400,
                content={
                    "message": f"Too many items (max {cfg.max_batch_items})",
                    "code": 400,
                    "data": None,
                },
            )
        total_chars = sum(len(t or "") for t in texts)
        if total_chars > cfg.max_total_chars:
            return JSONResponse(
                status_code=400,
                content={
                    "message": f"Payload too large (max {cfg.max_total_chars} chars)",
                    "code": 400,
                    "data": None,
                },
            )

        # Token-usage telemetry (#2): translate_batch surfaces the model usage
        # ONLY on a real (cache-miss) model call → we POST per model call.
        def _usage_sink(prompt_tokens: int, completion_tokens: int) -> None:
            fire_token_usage(cfg, {
                "feature": "translate",
                "kind": "llm",
                "userId": None if user_id == "anonymous" else user_id,
                "llmModel": cfg.model,
                "llmPromptTokens": prompt_tokens,
                "llmCompletionTokens": completion_tokens,
                "requestCount": 1,
            })

        translated = await translate_batch(
            request.app.state.openai,
            cfg.model,
            texts,
            body.sourceLang,
            body.targetLang,
            timeout=cfg.openai_timeout,
            cache=request.app.state.cache,
            usage_sink=_usage_sink,
        )

        translated_list = [
            {"id": i, "content": translated[i]} for i in range(len(texts))
        ]
        log.info(
            "[translate] user=%s items=%d chars=%d %s->%s",
            user_id, len(texts), total_chars, body.sourceLang, body.targetLang,
        )
        return JSONResponse(
            status_code=200,
            content={
                "message": "success",
                "code": 200,
                "data": {"translatedList": translated_list, "combinedText": None},
            },
        )

    return app


def get_app() -> FastAPI:
    """Factory entrypoint for uvicorn: `uvicorn app.main:get_app --factory`."""
    return create_app()
