"""Lock for the data-channel event payloads (`events.py`).

Freetalk only emits 2 lightweight events (`first_user_message` +
`agent.state`). The shape is deliberately small but iOS does subscribe
to `first_user_message` for analytics. Catch any field rename.
"""

from __future__ import annotations

import asyncio
import json

import pytest

import events


class _FakeRoom:
    def __init__(self):
        self.local_participant = _FakeLocalParticipant()


class _FakeLocalParticipant:
    def __init__(self):
        self.published: list[bytes] = []

    async def publish_data(self, payload, reliable=True):  # noqa: D401
        self.published.append(payload)


@pytest.mark.asyncio
async def test_first_user_message_shape():
    room = _FakeRoom()
    await events.emit_first_user_message(room, "Hello there")
    assert len(room.local_participant.published) == 1
    data = json.loads(room.local_participant.published[0])
    assert data == {"type": "first_user_message", "text": "Hello there"}


@pytest.mark.asyncio
async def test_agent_state_shape_with_extra_keys():
    """`agent.state` is observability — extra keys ride along but
    `type` MUST always be first-class so iOS can filter even if it
    decides to consume it later."""
    room = _FakeRoom()
    await events.emit_agent_state(room, {"phase": "listening", "turn": 3})
    data = json.loads(room.local_participant.published[0])
    assert data["type"] == "agent.state"
    assert data["phase"] == "listening"
    assert data["turn"] == 3


@pytest.mark.asyncio
async def test_publish_json_swallows_exception(monkeypatch):
    """If the room handle is dead we MUST not crash the session — log
    and move on. Catches a future refactor that re-raises and kills
    the agent process per data-channel hiccup."""
    room = _FakeRoom()

    async def boom(*_args, **_kwargs):
        raise RuntimeError("network blip")

    room.local_participant.publish_data = boom  # type: ignore[assignment]

    # Should NOT raise
    await events.publish_json(room, {"type": "test"})
