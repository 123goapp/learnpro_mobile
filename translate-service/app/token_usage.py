"""Best-effort token-usage telemetry → backend internal endpoint (HANDOFF v3 #2).

Fire-and-forget: never blocks or breaks the translate response. No-op when the
backend URL or internal key is not configured (unit tests / not yet wired).
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

import httpx

log = logging.getLogger("translate.token_usage")

# Keep strong refs so fire-and-forget tasks aren't GC'd mid-flight.
_bg_tasks: set[asyncio.Task] = set()


async def post_token_usage(settings: Any, payload: dict) -> None:
    url = (getattr(settings, "backend_internal_url", "") or "").rstrip("/")
    key = getattr(settings, "internal_agent_key", "") or ""
    if not url or not key:
        return
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                f"{url}/learn-pro/v1/internal/token-usage",
                json=payload,
                headers={"X-Internal-Key": key},
            )
            resp.raise_for_status()
    except Exception as e:  # noqa: BLE001
        log.warning("[token-usage] post failed: %s", e)


def fire_token_usage(settings: Any, payload: dict) -> None:
    """Schedule the POST without blocking the caller (async context). No-op when
    not configured or when there is no running event loop."""
    url = (getattr(settings, "backend_internal_url", "") or "").rstrip("/")
    key = getattr(settings, "internal_agent_key", "") or ""
    if not url or not key:
        return
    try:
        task = asyncio.create_task(post_token_usage(settings, payload))
        _bg_tasks.add(task)
        task.add_done_callback(_bg_tasks.discard)
    except RuntimeError:
        # No running loop — skip telemetry rather than raise.
        pass
