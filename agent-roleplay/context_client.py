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
