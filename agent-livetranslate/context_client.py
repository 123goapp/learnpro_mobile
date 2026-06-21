"""Backend internal API client for the LiveTranslate agent.

Translate sessions persist each turn to the SAME `progress_freetalk`
table the Freetalk agent uses, under a `FreetalkHistory` row with
`type=translate` (bootstrapped by the backend token endpoint). We reuse
the existing internal Freetalk message endpoint rather than inventing a
new table/route — keeps it additive and FE-impact=0.

  - source utterance  → userType="user"
  - translation       → userType="ai"

Auth: every call sends `X-Internal-Key: $INTERNAL_AGENT_KEY` validated by
the backend `InternalAgentGuard`.

Persistence is BEST-EFFORT: a dropped turn must never stall the live
interpreter pipeline, so failures are logged and swallowed.
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

log = logging.getLogger("agent.livetranslate.client")


class TranslateBackendClient:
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

    async def add_message(
        self,
        conversation_id: int,
        *,
        user_type: str,
        text: str,
        sequence: int | None = None,
    ) -> dict[str, Any] | None:
        """POST one turn to the TRANSLATE conversation's progress_freetalk.

        Backend route (shared with Freetalk):
        `POST /learn-pro/v1/internal/freetalk/conversations/:id/messages`.

        Best-effort — log + swallow. The live pipeline must not block on a
        persistence hiccup.
        """
        if not conversation_id:
            return None
        url = (
            f"{self.base_url}/learn-pro/v1/internal/freetalk/conversations/"
            f"{conversation_id}/messages"
        )
        body: dict[str, Any] = {"userType": user_type, "text": text}
        if sequence is not None:
            body["sequence"] = sequence
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(url, json=body, headers=self._headers)
                resp.raise_for_status()
                return resp.json()
        except Exception as e:  # noqa: BLE001
            log.warning(
                "[translate-client] add_message failed for conv=%s type=%s: %s",
                conversation_id, user_type, e,
            )
            return None

    async def trigger_summary_initial(
        self, conversation_id: int, user_id: str
    ) -> dict[str, Any] | None:
        """Ask backend to LLM-generate a CONTENT-BASED title for the
        TRANSLATE conversation in the user's NATIVE language.

        Backend route (shared with Freetalk, type-agnostic):
        `POST /learn-pro/v1/internal/freetalk/conversations/:id/summary-initial?userId=...`.
        It reads the conversation's persisted turns straight from Postgres
        (`progress_freetalk` — exactly the rows `add_message` writes here),
        builds a native-language title prompt, calls the LLM with
        `force=true`, and overwrites the placeholder "Phiên dịch HH:mm DD/MM"
        name the token endpoint seeded — yielding a title like Freetalk's
        "Du lịch Đà Lạt 🏔️".

        Fired after enough translate turns are persisted (so the LLM has
        content to title from) and again on disconnect as a safety net.

        Best-effort: log + swallow failures. The placeholder stays visible
        so the history row never disappears.
        """
        if not conversation_id:
            return None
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
                "[translate-client] trigger_summary_initial failed for conv=%s: %s",
                conversation_id, e,
            )
            return None
