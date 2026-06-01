"""LiveKit data-channel events for the Freetalk agent.

Freetalk has a MUCH lighter event surface than LearnPath/RolePlay —
iOS Talk screen doesn't show tasks, progress bars, or evaluation
gauges. It's a chat bubble UI driven entirely by LiveKit
transcription. The only data-channel events we publish are:

  - `first_user_message`  — fired once when STT confirms the user's
                            opening turn (used for debug; iOS ignores).
  - `agent.state`         — observability heartbeat (kept off-protocol
                            so iOS Codable changes are NOT needed).

iOS does NOT read `lesson.completed` / `completed_tasks` here — those
events belong to LearnPath/RolePlay surfaces. We intentionally omit
them so a future "Freetalk Result" screen, if ever built, can pick its
own event shape from scratch.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from livekit import rtc

log = logging.getLogger("agent.freetalk.events")


async def publish_json(
    room: rtc.Room, payload: dict[str, Any], *, reliable: bool = True
) -> None:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    try:
        await room.local_participant.publish_data(payload=data, reliable=reliable)
        log.debug("Published event: %s", payload.get("type"))
    except Exception as e:  # noqa: BLE001
        log.exception("Failed to publish %s: %s", payload.get("type"), e)


async def emit_first_user_message(room: rtc.Room, text: str) -> None:
    await publish_json(
        room,
        {"type": "first_user_message", "text": text},
        reliable=False,
    )


async def emit_agent_state(room: rtc.Room, state: dict[str, Any]) -> None:
    await publish_json(
        room, {"type": "agent.state", **state}, reliable=False
    )
