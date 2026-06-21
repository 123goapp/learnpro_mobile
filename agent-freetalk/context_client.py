"""Backend internal API client for Freetalk agent.

ALL persistence + context reads go through HTTP to the NestJS backend
(rather than touching Postgres directly) so we reuse the existing
`FreetalkService` invariants — caching, cache invalidation, summary
generation, exit-time stamping — without duplicating logic.

Auth: every call sends `X-Internal-Key: $INTERNAL_AGENT_KEY` which the
backend `InternalAgentGuard` validates.
"""

from __future__ import annotations

import logging
from typing import Any

import httpx
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

log = logging.getLogger("agent.freetalk.client")


class FreetalkBackendClient:
    """HTTP client for backend Freetalk endpoints.

    Two surfaces:
      - `/internal/agent-context/freetalk/:id`  (read context bundle)
      - `/freetalk/conversations/:id/...`       (write turns / trigger
                                                  summary / update exit)
    """

    def __init__(self, base_url: str, internal_key: str, timeout: float = 10.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.internal_key = internal_key
        self.timeout = timeout

    async def post_token_usage(self, payload: dict) -> None:
        """Best-effort: ghi token usage 1 phiên agent (dashboard 'Chi phí AI').
        1 POST/phiên lúc đóng. Lỗi -> nuốt, KHÔNG chặn agent."""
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

    @property
    def _headers(self) -> dict[str, str]:
        return {"X-Internal-Key": self.internal_key, "Content-Type": "application/json"}

    # ── Context (read) ──────────────────────────────────────────

    async def get_freetalk_context(
        self, conversation_id: int, user_id: str | None = None
    ) -> dict[str, Any]:
        """Fetch the full agent-context bundle for a Freetalk session.

        Backend route: `GET /learn-pro/v1/internal/agent-context/freetalk/:id`.
        See `AgentContextService.getFreetalkContext` for the response
        shape (conversation + recentMessages + user + tutor).
        """
        url = (
            f"{self.base_url}/learn-pro/v1/internal/agent-context/"
            f"freetalk/{conversation_id}"
        )
        params: dict[str, Any] = {}
        if user_id:
            params["userId"] = user_id
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.get(url, params=params, headers=self._headers)
            resp.raise_for_status()
            return resp.json()

    # ── Turn persistence (write) ────────────────────────────────

    @retry(
        retry=retry_if_exception_type((httpx.HTTPError, httpx.TimeoutException)),
        wait=wait_exponential(multiplier=0.5, min=0.5, max=4),
        stop=stop_after_attempt(3),
        reraise=True,
    )
    async def add_message(
        self,
        conversation_id: int,
        *,
        user_type: str,
        text: str,
        sequence: int | None = None,
    ) -> dict[str, Any]:
        """POST a single turn to `progress_freetalk`.

        Backend route: `POST /learn-pro/v1/internal/freetalk/conversations/:id/messages`.
        The `internal/...` prefix routes us through `InternalAgentGuard`
        (X-Internal-Key auth) instead of the user-facing `AuthGuard`
        (Bearer JWT) — agent doesn't hold a user JWT. The service
        logic is shared with the user-facing controller.

        Retries on transient network errors (3 attempts, expo backoff
        capped 4s) since dropping a turn on the floor would corrupt
        conversation memory permanently.
        """
        url = (
            f"{self.base_url}/learn-pro/v1/internal/freetalk/conversations/"
            f"{conversation_id}/messages"
        )
        body: dict[str, Any] = {"userType": user_type, "text": text}
        if sequence is not None:
            body["sequence"] = sequence
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(url, json=body, headers=self._headers)
            resp.raise_for_status()
            return resp.json()

    async def trigger_summary(self, conversation_id: int) -> dict[str, Any] | None:
        """Ask backend to (re)generate the conversation summary.

        Backend route: `POST /learn-pro/v1/internal/freetalk/conversations/:id/summary`.
        Backend caches the result; calling more often than the cache
        TTL is essentially free but still avoid abuse.

        Returns the parsed JSON on success, None on any failure (we
        log but do NOT raise — summary refresh is best-effort, the
        session can keep going with the previous summary).
        """
        url = (
            f"{self.base_url}/learn-pro/v1/internal/freetalk/conversations/"
            f"{conversation_id}/summary"
        )
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(url, headers=self._headers)
                resp.raise_for_status()
                return resp.json()
        except Exception as e:  # noqa: BLE001
            log.warning(
                "[freetalk-client] trigger_summary failed for conv=%s: %s",
                conversation_id, e,
            )
            return None

    async def trigger_summary_initial(
        self, conversation_id: int, user_id: str
    ) -> dict[str, Any] | None:
        """Ask backend to LLM-generate a topic title for the conversation.

        Backend route: `POST /learn-pro/v1/internal/freetalk/conversations/:id/summary-initial?userId=...`.
        Backend forces overwrite of the placeholder "Trò chuyện HH:mm
        DD/MM" name with a topic-based one (e.g. "Du lịch Đà Lạt 🏔️").

        Fired after the agent persists the user's 3rd turn — enough
        chat for the LLM to pick a meaningful title, soon enough that
        the iOS history list still feels "fresh" when user backgrounds
        the app.

        Best-effort: log + swallow failures. The placeholder stays
        visible so the row never disappears from "Gần đây".
        """
        url = (
            f"{self.base_url}/learn-pro/v1/internal/freetalk/conversations/"
            f"{conversation_id}/summary-initial"
        )
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(
                    url, params={"userId": user_id}, headers=self._headers
                )
                resp.raise_for_status()
                return resp.json()
        except Exception as e:  # noqa: BLE001
            log.warning(
                "[freetalk-client] trigger_summary_initial failed for conv=%s: %s",
                conversation_id, e,
            )
            return None

    async def delete_conversation(
        self, conversation_id: int
    ) -> dict[str, Any] | None:
        """Soft-delete a conversation that ended too short to keep.

        Backend route: `DELETE /learn-pro/v1/internal/freetalk/conversations/:id`.
        Used by the disconnect handler when `total_user_turns < 2` —
        per UX requirement, those rows shouldn't pollute the iOS
        "Gần đây" history list.

        Best-effort: log + swallow failures. Worst case the row stays
        with its placeholder name (still hidden by the iOS-side
        compactMap filter on a default-named row anyway, but kept in
        DB for analytics).
        """
        url = (
            f"{self.base_url}/learn-pro/v1/internal/freetalk/conversations/"
            f"{conversation_id}"
        )
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.delete(url, headers=self._headers)
                resp.raise_for_status()
                return resp.json()
        except Exception as e:  # noqa: BLE001
            log.warning(
                "[freetalk-client] delete_conversation failed for conv=%s: %s",
                conversation_id, e,
            )
            return None

    async def update_exit_time(
        self, conversation_id: int, user_id: str
    ) -> dict[str, Any] | None:
        """Stamp `exitedAt = NOW()` on the conversation.

        Backend route: `PATCH /learn-pro/v1/internal/freetalk/conversations/:id/exit-time`.
        Used on `participant_disconnected` so the next welcome-back
        kickoff has an accurate time-gap context.

        Best-effort — log + swallow errors. Worst case the kickoff
        just falls back to `lastMessageAt` for time-away.
        """
        url = (
            f"{self.base_url}/learn-pro/v1/internal/freetalk/conversations/"
            f"{conversation_id}/exit-time"
        )
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.patch(
                    url, json={"userId": user_id}, headers=self._headers
                )
                resp.raise_for_status()
                return resp.json()
        except Exception as e:  # noqa: BLE001
            log.warning(
                "[freetalk-client] update_exit_time failed for conv=%s: %s",
                conversation_id, e,
            )
            return None
