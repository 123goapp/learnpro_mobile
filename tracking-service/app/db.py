"""Dedicated Postgres persistence (asyncpg) for telemetry events.

A separate database/instance from the core app — so the high write volume
(every API call + every STT/TTS/LLM/Azure event) never competes for the core
app's connection pool, WAL, or autovacuum. Writes arrive in batches from the
in-memory buffer (see buffer.py); reads (stats/export) are admin-only.
"""

from __future__ import annotations

import logging
from typing import Any, Sequence

import asyncpg

log = logging.getLogger("tracking.db")

# One flat append-only table. created_at indexed for time-range queries;
# event_name/service indexed for grouped aggregates. Nothing references this
# table (no FK) so it can be truncated/rotated freely for retention.
CREATE_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS tracking_events (
    id              BIGSERIAL PRIMARY KEY,
    env             TEXT,
    user_id         TEXT,
    event_name      TEXT NOT NULL,
    service         TEXT,
    value           DOUBLE PRECISION,
    method          TEXT,
    payment_status  TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- `env` ('dev'/'prod') lets ONE tracking VPS serve both environments: each
-- nginx edge tags its traffic via the X-Tracking-Env header. Added idempotently
-- so an existing table (no env column yet) is upgraded in place.
ALTER TABLE tracking_events ADD COLUMN IF NOT EXISTS env TEXT;
CREATE INDEX IF NOT EXISTS idx_tracking_events_created_at ON tracking_events (created_at);
CREATE INDEX IF NOT EXISTS idx_tracking_events_event_name ON tracking_events (event_name);
CREATE INDEX IF NOT EXISTS idx_tracking_events_service ON tracking_events (service);
CREATE INDEX IF NOT EXISTS idx_tracking_events_env ON tracking_events (env);
"""

INSERT_SQL = """
INSERT INTO tracking_events (env, user_id, event_name, service, value, method, payment_status, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, now()))
"""


async def connect(dsn: str, *, min_size: int = 1, max_size: int = 4) -> asyncpg.Pool:
    """Create the asyncpg pool. Small pool — this service only batch-inserts."""
    return await asyncpg.create_pool(dsn=dsn, min_size=min_size, max_size=max_size)


async def ensure_schema(pool: asyncpg.Pool) -> None:
    async with pool.acquire() as conn:
        await conn.execute(CREATE_SCHEMA_SQL)


def _row_tuple(row: dict[str, Any]) -> tuple:
    return (
        row.get("env"),
        row.get("user_id"),
        row.get("event_name"),
        row.get("service"),
        row.get("value"),
        row.get("method"),
        row.get("payment_status"),
        row.get("created_at"),
    )


async def insert_batch(pool: asyncpg.Pool, rows: Sequence[dict[str, Any]]) -> int:
    """Batch-insert event rows. Returns the number inserted."""
    if not rows:
        return 0
    payload = [_row_tuple(r) for r in rows]
    async with pool.acquire() as conn:
        await conn.executemany(INSERT_SQL, payload)
    return len(payload)


async def query_stats(
    pool: asyncpg.Pool,
    *,
    from_ts=None,
    to_ts=None,
    env: str | None = None,
    event_name: str | None = None,
    service: str | None = None,
    limit: int = 500,
) -> list[dict[str, Any]]:
    """Aggregate latency per (env, event_name, service): count + avg/min/max/p50/p95."""
    where: list[str] = []
    args: list[Any] = []
    if from_ts is not None:
        args.append(from_ts)
        where.append(f"created_at >= ${len(args)}")
    if to_ts is not None:
        args.append(to_ts)
        where.append(f"created_at <= ${len(args)}")
    if env:
        args.append(env)
        where.append(f"env = ${len(args)}")
    if event_name:
        args.append(event_name)
        where.append(f"event_name = ${len(args)}")
    if service:
        args.append(service)
        where.append(f"service = ${len(args)}")
    where_sql = ("WHERE " + " AND ".join(where)) if where else ""
    args.append(limit)
    limit_pos = len(args)

    sql = f"""
        SELECT env, event_name, service,
               COUNT(*)                                              AS count,
               AVG(value)                                            AS avg_value,
               MIN(value)                                            AS min_value,
               MAX(value)                                            AS max_value,
               PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY value)    AS p50_value,
               PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY value)   AS p95_value
        FROM tracking_events
        {where_sql}
        GROUP BY env, event_name, service
        ORDER BY count DESC
        LIMIT ${limit_pos}
    """
    async with pool.acquire() as conn:
        records = await conn.fetch(sql, *args)
    return [dict(r) for r in records]


async def query_rows(
    pool: asyncpg.Pool,
    *,
    from_ts=None,
    to_ts=None,
    env: str | None = None,
    event_name: str | None = None,
    service: str | None = None,
    limit: int = 5000,
) -> list[dict[str, Any]]:
    """Raw rows for CSV export (most recent first, bounded)."""
    where: list[str] = []
    args: list[Any] = []
    if from_ts is not None:
        args.append(from_ts)
        where.append(f"created_at >= ${len(args)}")
    if to_ts is not None:
        args.append(to_ts)
        where.append(f"created_at <= ${len(args)}")
    if env:
        args.append(env)
        where.append(f"env = ${len(args)}")
    if event_name:
        args.append(event_name)
        where.append(f"event_name = ${len(args)}")
    if service:
        args.append(service)
        where.append(f"service = ${len(args)}")
    where_sql = ("WHERE " + " AND ".join(where)) if where else ""
    args.append(limit)
    limit_pos = len(args)

    sql = f"""
        SELECT id, env, user_id, event_name, service, value, method, payment_status, created_at
        FROM tracking_events
        {where_sql}
        ORDER BY created_at DESC
        LIMIT ${limit_pos}
    """
    async with pool.acquire() as conn:
        records = await conn.fetch(sql, *args)
    return [dict(r) for r in records]
