"""Fetch the demo ("Học thử") trial-lesson context from the backend.

The demo agent (registered as `demo-agent`) is dispatched with only
`{userId, level, native_language}` in job metadata — NO lessonId, NO goal.
The backend resolves the single trial lesson from the user's Survey choices
(CEFR level + first achievement → goal) and returns it via
`GET /internal/agent-context/demo?userId=...`. See
`backend/.../agent-context.service.ts::getDemoContext`.
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

log = logging.getLogger("agent.context")


class AgentContextClient:
    def __init__(self, base_url: str, internal_key: str, timeout: float = 10.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.internal_key = internal_key
        self.timeout = timeout

    async def post_token_usage(self, payload: dict) -> None:
        """Best-effort: ghi token usage 1 phiên agent (dashboard 'Chi phí AI').
        1 POST/phiên lúc đóng. Lỗi -> nuốt, KHÔNG chặn agent (mirror
        refresh_user_summary)."""
        url = f"{self.base_url}/learn-pro/v1/internal/token-usage"
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(
                    url,
                    json=payload,
                    headers={"X-Internal-Key": self.internal_key},
                )
                resp.raise_for_status()
        except Exception as e:  # noqa: BLE001
            logging.warning("[token-usage] post failed: %s", e)

    async def get_demo_context(self, user_id: str) -> dict[str, Any]:
        """Resolve the trial lesson for `user_id`.

        Returns `{demo, user, tutor}`. Raises (httpx HTTPStatusError) when the
        backend can't resolve the (level, goal) — by design the backend throws
        a clear 4xx instead of silently guessing, so the worker aborts the job
        rather than teaching arbitrary content.
        """
        url = f"{self.base_url}/learn-pro/v1/internal/agent-context/demo"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.get(
                url,
                params={"userId": user_id},
                headers={"X-Internal-Key": self.internal_key},
            )
            resp.raise_for_status()
            return resp.json()

    async def refresh_user_summary(self, user_id: str) -> None:
        """Trigger backend recompute of `user_evaluation_summaries.dimensions`
        after the agent persists DEMO evaluation rows via direct SQL (which
        bypasses the REST `afterEvaluationHistorySaved` hook). Best-effort —
        the caller logs + swallows failures so the demo never blocks on it.
        Mirrors the LearnPath agent. 2026-06-03."""
        url = f"{self.base_url}/learn-pro/v1/internal/evaluation/refresh-user-summary"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(
                url,
                json={"userId": user_id},
                headers={"X-Internal-Key": self.internal_key},
            )
            resp.raise_for_status()
