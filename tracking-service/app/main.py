"""FastAPI app — the tracking (telemetry) endpoint the iOS app already calls.

    POST /learn-pro/v1/tracking-server/tracking-api
    body  {"eventName", "service", "value", "method", "paymentStatus"}
    resp  200 {"message":"ok","code":200,"data":null}   (FE ignores the body)

The handler validates + enqueues the event and returns 200 immediately; a
background buffer batch-writes to a DEDICATED Postgres (see db.py / buffer.py),
so the core app DB and event loop are never touched by this high-frequency path.

nginx routes ONLY this exact path (+ /stats, /export) here; every other
`/learn-pro/v1/...` route — including `tracking-server/time-connect` and
`time-response` — stays on the NestJS backend. FE base URL is unchanged.

Admin read-side (`/stats`, `/export`) is gated by `X-Admin-Key`; disabled when
`TRACKING_ADMIN_KEY` is unset.
"""

from __future__ import annotations

import contextlib
import csv
import io
import logging
from datetime import datetime
from typing import Any, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict

from . import db
from .auth import AuthError, verify_user_id, verify_user_id_optional
from .buffer import IngestBuffer
from .config import Settings, load_settings

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("tracking.main")

INGEST_PATH = "/learn-pro/v1/tracking-server/tracking-api"
STATS_PATH = "/learn-pro/v1/tracking-server/tracking-api/stats"
EXPORT_PATH = "/learn-pro/v1/tracking-server/tracking-api/export"


class TrackingEvent(BaseModel):
    # Lenient — telemetry must never 422. Matches the iOS TrackingBody.
    # Uses typing.Optional (not `X | None`) so pydantic can resolve the field
    # types on any Python >= 3.9, not just the 3.11 runtime image.
    eventName: Optional[str] = None
    service: Optional[str] = None
    value: Optional[float] = None
    method: Optional[str] = None
    paymentStatus: Optional[str] = None

    model_config = ConfigDict(extra="ignore")


def _trunc(s: str | None, n: int) -> str | None:
    if s is None:
        return None
    return s[:n] if len(s) > n else s


def _parse_ts(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def create_app(
    settings: Settings | None = None,
    *,
    buffer: IngestBuffer | None = None,
    pool: Any | None = None,
) -> FastAPI:
    cfg = settings or load_settings()

    @contextlib.asynccontextmanager
    async def lifespan(app: FastAPI):
        owns = False
        if app.state.buffer is None:
            # Production path: connect the dedicated Postgres + start the buffer.
            real_pool = await db.connect(cfg.database_url)
            await db.ensure_schema(real_pool)
            app.state.pool = real_pool
            buf = IngestBuffer(
                lambda rows: db.insert_batch(real_pool, rows),
                flush_max_rows=cfg.flush_max_rows,
                flush_interval_s=cfg.flush_interval_s,
                queue_max=cfg.queue_max,
            )
            await buf.start()
            app.state.buffer = buf
            owns = True
            log.info(
                "[tracking] buffer started (flush_max=%d interval=%.1fs queue_max=%d)",
                cfg.flush_max_rows, cfg.flush_interval_s, cfg.queue_max,
            )
        try:
            yield
        finally:
            if owns:
                await app.state.buffer.stop()
                await app.state.pool.close()

    app = FastAPI(title="linaoi tracking", version="1.0.0", lifespan=lifespan)
    app.state.settings = cfg
    app.state.buffer = buffer  # injected (tests) → lifespan skips DB
    app.state.pool = pool

    @app.exception_handler(AuthError)
    async def _auth_handler(_req: Request, exc: AuthError) -> JSONResponse:
        return JSONResponse(status_code=401, content={"message": exc.message, "code": 401, "data": None})

    def require_admin(x_admin_key: str | None = Header(default=None)) -> None:
        if not cfg.admin_key or x_admin_key != cfg.admin_key:
            raise HTTPException(status_code=403, detail="forbidden")

    @app.get("/health")
    async def health() -> dict[str, object]:
        buf = app.state.buffer
        return {
            "status": "ok",
            "accepted": getattr(buf, "accepted", 0),
            "dropped": getattr(buf, "dropped", 0),
            "flushed": getattr(buf, "flushed", 0),
        }

    @app.post(INGEST_PATH)
    async def ingest(
        body: TrackingEvent,
        request: Request,
        authorization: str | None = Header(default=None),
        x_tracking_env: str | None = Header(default=None),
    ) -> JSONResponse:
        # Capture userId from the app's existing Bearer JWT. Strict only when
        # TRACKING_REQUIRE_AUTH=true; otherwise best-effort (null on failure).
        if cfg.require_auth:
            user_id: str | None = verify_user_id(authorization, cfg.jwt_public_key, cfg.jwt_algorithm)
        else:
            user_id = verify_user_id_optional(authorization, cfg.jwt_public_key, cfg.jwt_algorithm)

        row = {
            "env": (x_tracking_env or cfg.env_default) or None,
            "user_id": user_id,
            "event_name": _trunc(body.eventName or "", cfg.max_event_name_len),
            "service": _trunc(body.service or "", cfg.max_service_len),
            "value": float(body.value) if body.value is not None else None,
            "method": _trunc(body.method or "", cfg.max_method_len),
            "payment_status": _trunc(body.paymentStatus or "", cfg.max_payment_status_len),
            "created_at": None,  # DB default now()
        }
        request.app.state.buffer.offer(row)
        return JSONResponse(status_code=200, content={"message": "ok", "code": 200, "data": None})

    @app.get(STATS_PATH)
    async def stats(
        request: Request,
        _admin: None = Depends(require_admin),
        fromDate: str | None = Query(default=None),
        toDate: str | None = Query(default=None),
        env: str | None = Query(default=None),
        eventName: str | None = Query(default=None),
        service: str | None = Query(default=None),
        limit: int = Query(default=500, ge=1, le=5000),
    ) -> JSONResponse:
        rows = await db.query_stats(
            request.app.state.pool,
            from_ts=_parse_ts(fromDate),
            to_ts=_parse_ts(toDate),
            env=env,
            event_name=eventName,
            service=service,
            limit=limit,
        )
        return JSONResponse(status_code=200, content={"message": "ok", "code": 200, "data": rows})

    @app.get(EXPORT_PATH)
    async def export(
        request: Request,
        _admin: None = Depends(require_admin),
        fromDate: str | None = Query(default=None),
        toDate: str | None = Query(default=None),
        env: str | None = Query(default=None),
        eventName: str | None = Query(default=None),
        service: str | None = Query(default=None),
        limit: int = Query(default=5000, ge=1, le=100000),
    ) -> Response:
        rows = await db.query_rows(
            request.app.state.pool,
            from_ts=_parse_ts(fromDate),
            to_ts=_parse_ts(toDate),
            env=env,
            event_name=eventName,
            service=service,
            limit=limit,
        )
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["id", "env", "user_id", "event_name", "service", "value", "method", "payment_status", "created_at"])
        for r in rows:
            writer.writerow([
                r.get("id"), r.get("env"), r.get("user_id"), r.get("event_name"), r.get("service"),
                r.get("value"), r.get("method"), r.get("payment_status"), r.get("created_at"),
            ])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="tracking-events.csv"'},
        )

    return app


def get_app() -> FastAPI:
    """Factory entrypoint for uvicorn: `uvicorn app.main:get_app --factory`."""
    return create_app()
