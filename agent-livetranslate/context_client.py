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
