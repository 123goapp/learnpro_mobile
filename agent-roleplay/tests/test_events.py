"""iOS data-channel event payload regression — mirrors agent-learnpath's
test_events.py. If any shape here changes, iOS LiveKitLessonEvent.parse
silently drops the event."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock

import pytest

from events import (
    emit_completed_tasks,
    emit_evaluation_result,
    emit_evaluation_skipped,
    emit_first_user_message,
    emit_lesson_completed,
)


def _make_room():
    room = MagicMock()
    room.local_participant = MagicMock()
    pub = AsyncMock()
    room.local_participant.publish_data = pub
    return room, pub


def _captured(pub):
    last = pub.await_args_list[-1]
    data_bytes = last.kwargs.get("payload") or last.args[0]
    if isinstance(data_bytes, bytes):
        data_bytes = data_bytes.decode("utf-8")
    return json.loads(data_bytes)


@pytest.mark.asyncio
async def test_completed_tasks_payload_shape():
    """iOS LiveKitLessonEvent uses field name `tasks` (NOT `taskIds`)."""
    room, pub = _make_room()
    await emit_completed_tasks(room, [1, 2])
    p = _captured(pub)
    assert p["type"] == "completed_tasks"
    assert p["tasks"] == [1, 2]


@pytest.mark.asyncio
async def test_lesson_completed_payload_shape():
    """RolePlay end emits `lesson.completed` (same event as Tab 1) with
    a `message` string. iOS parses message as the AI's closing line."""
    room, pub = _make_room()
    await emit_lesson_completed(room, "Roleplay complete")
    p = _captured(pub)
    assert p["type"] == "lesson.completed"
    assert p["message"] == "Roleplay complete"


@pytest.mark.asyncio
async def test_evaluation_result_5_score_shape():
    """Pronunciation score payload — iOS walks 3 levels of nesting:
    json.message.data.data.rawAssessmentResponse.scores[]."""
    room, pub = _make_room()
    await emit_evaluation_result(
        room,
        pron_score=88,
        fluency_score=84,
        prosody_score=80,
        grammar_score=0,
        comm_score=0,
    )
    p = _captured(pub)
    assert p["type"] == "evaluation_message"
    assert p["message"]["type"] == "evaluation.result"
    scores = p["message"]["data"]["data"]["rawAssessmentResponse"]["scores"]
    by_key = {s["key"]: s["score"] for s in scores}
    assert by_key["pron_score"] == 88
    assert by_key["fluency_score"] == 84
    assert by_key["prosody_score"] == 80


@pytest.mark.asyncio
async def test_evaluation_skipped_shape():
    room, pub = _make_room()
    await emit_evaluation_skipped(room)
    p = _captured(pub)
    assert p["type"] == "evaluation_message"
    assert p["message"]["type"] == "evaluation.skipped"


@pytest.mark.asyncio
async def test_first_user_message_shape():
    room, pub = _make_room()
    await emit_first_user_message(room, "Hi, I'm Mike")
    p = _captured(pub)
    assert p["type"] == "first_user_message"
    assert p["text"] == "Hi, I'm Mike"
