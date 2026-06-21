"""Fetch lesson context from backend internal endpoint."""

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

    async def get_learning_context(self, lesson_id: int, user_id: str | None = None) -> dict[str, Any]:
        url = f"{self.base_url}/learn-pro/v1/internal/agent-context/learning/{lesson_id}"
        params: dict[str, Any] = {}
        if user_id:
            params["userId"] = user_id
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.get(
                url,
                params=params,
                headers={"X-Internal-Key": self.internal_key},
            )
            resp.raise_for_status()
            return resp.json()

    async def get_roleplay_context(self, roleplay_id: int, user_id: str | None = None) -> dict[str, Any]:
        url = f"{self.base_url}/learn-pro/v1/internal/agent-context/roleplay/{roleplay_id}"
        params: dict[str, Any] = {}
        if user_id:
            params["userId"] = user_id
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.get(
                url,
                params=params,
                headers={"X-Internal-Key": self.internal_key},
            )
            resp.raise_for_status()
            return resp.json()

    async def refresh_user_summary(self, user_id: str) -> None:
        """Trigger backend to recompute `user_evaluation_summaries.dimensions`
        for this user. Called after `insert_evaluation_history` so the Home
        skill scores reflect the new session — the agent persists eval rows
        via direct SQL, bypassing the REST path that normally fires
        `afterEvaluationHistorySaved`. Best-effort: never block the agent on
        failure (logged + swallowed in the caller). 2026-06-03."""
        url = f"{self.base_url}/learn-pro/v1/internal/evaluation/refresh-user-summary"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(
                url,
                json={"userId": user_id},
                headers={"X-Internal-Key": self.internal_key},
            )
            resp.raise_for_status()
