"""Bug-3 regression: iOS data-channel event payload shapes.

If any of these tests fail, an iOS event handler will silently drop the
message (LiveKitLessonEvent.parse returns nil) — surfacing as "no progress
bar", "no result screen", "scores all 0", or "lesson never ends".
"""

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
    emit_lesson_progress,
)


def _make_room_mock() -> tuple[MagicMock, AsyncMock]:
    """Build a room mock that captures publish_data calls."""
    room = MagicMock()
    room.local_participant = MagicMock()
    pub = AsyncMock()
    room.local_participant.publish_data = pub
    return room, pub


def _captured_payload(pub_mock: AsyncMock) -> dict:
    """Pull the JSON payload from the last publish_data call."""
    assert pub_mock.await_count >= 1, "publish_data never awaited"
    last = pub_mock.await_args_list[-1]
    data_bytes = last.kwargs.get("payload") or last.args[0]
    if isinstance(data_bytes, bytes):
        data_bytes = data_bytes.decode("utf-8")
    return json.loads(data_bytes)


@pytest.mark.asyncio
async def test_lesson_completed_shape_matches_ios_contract():
    room, pub = _make_room_mock()
    await emit_lesson_completed(room, "Bạn làm rất tốt!")
    payload = _captured_payload(pub)
    assert payload["type"] == "lesson.completed"
    assert payload["message"] == "Bạn làm rất tốt!"


@pytest.mark.asyncio
async def test_lesson_progress_required_fields():
    """iOS parser requires completedSteps, totalSteps, percent on every
    progress event. Optional: progressId, stepType."""
    room, pub = _make_room_mock()
    await emit_lesson_progress(
        room,
        completed_steps=3,
        total_steps=12,
        percent=25.0,
        progress_id=None,
        step_type="vocabulary",
    )
    p = _captured_payload(pub)
    assert p["type"] == "lesson.progress"
    assert p["completedSteps"] == 3
    assert p["totalSteps"] == 12
    assert p["percent"] == 25.0
    # step_type is optional but must be the production string when set.
    assert p["stepType"] == "vocabulary"
    # progressId omitted when None — iOS treats absence as "no scoreable turn"
    assert "progressId" not in p


@pytest.mark.asyncio
async def test_lesson_progress_with_progress_id():
    room, pub = _make_room_mock()
    await emit_lesson_progress(
        room,
        completed_steps=5,
        total_steps=12,
        percent=42.0,
        progress_id=789,
        step_type="blank",
    )
    p = _captured_payload(pub)
    assert p["progressId"] == 789


@pytest.mark.asyncio
async def test_evaluation_result_nested_shape_for_ios():
    """iOS LiveKitLessonEvent.parseEvaluationMessage walks:
       json.message.data.data.rawAssessmentResponse.scores[]
    If any layer of nesting is dropped, iOS silently ignores the score."""
    room, pub = _make_room_mock()
    await emit_evaluation_result(
        room,
        pron_score=92,
        fluency_score=88,
        prosody_score=85,
    )
    p = _captured_payload(pub)
    assert p["type"] == "evaluation_message"
    msg = p["message"]
    assert msg["type"] == "evaluation.result"
    scores = msg["data"]["data"]["rawAssessmentResponse"]["scores"]
    by_key = {s["key"]: s["score"] for s in scores}
    assert by_key["pron_score"] == 92
    assert by_key["fluency_score"] == 88
    assert by_key["prosody_score"] == 85


@pytest.mark.asyncio
async def test_evaluation_result_omits_ungraded_grammar_and_comm():
    """Tab 1 Learning does NOT score grammar / communication. The agent must
    OMIT those keys (not send 0) so the iOS score card shows only the components
    present — iOS iterates scores[] and skips absent keys. Sending 0 would draw
    two empty/zero rows the user does not want."""
    room, pub = _make_room_mock()
    await emit_evaluation_result(
        room,
        pron_score=92,
        fluency_score=88,
        prosody_score=85,
    )
    scores = _captured_payload(pub)["message"]["data"]["data"]["rawAssessmentResponse"]["scores"]
    keys = {s["key"] for s in scores}
    assert keys == {"pron_score", "fluency_score", "prosody_score"}
    assert "grammar_score" not in keys
    assert "comm_score" not in keys


@pytest.mark.asyncio
async def test_evaluation_result_includes_grammar_and_comm_when_provided():
    """When grammar / communication ARE scored (e.g. the RolePlay flow reusing
    this helper), passing explicit values keeps the keys present."""
    room, pub = _make_room_mock()
    await emit_evaluation_result(
        room,
        pron_score=90,
        fluency_score=80,
        prosody_score=70,
        grammar_score=75,
        comm_score=65,
    )
    scores = _captured_payload(pub)["message"]["data"]["data"]["rawAssessmentResponse"]["scores"]
    by_key = {s["key"]: s["score"] for s in scores}
    assert by_key["grammar_score"] == 75
    assert by_key["comm_score"] == 65


@pytest.mark.asyncio
async def test_evaluation_result_includes_accuracy_and_completeness_when_provided():
    """Tab 1 Learning + Demo pass the two extra Azure metrics. When present they
    must appear in scores[] in display order: pron, accuracy, fluency,
    completeness, prosody — so the iOS card can render all five Azure rows."""
    room, pub = _make_room_mock()
    await emit_evaluation_result(
        room,
        pron_score=92,
        accuracy_score=95,
        fluency_score=88,
        completeness_score=100,
        prosody_score=85,
    )
    scores = _captured_payload(pub)["message"]["data"]["data"]["rawAssessmentResponse"]["scores"]
    by_key = {s["key"]: s["score"] for s in scores}
    assert by_key["accuracy_score"] == 95
    assert by_key["completeness_score"] == 100
    # Display order preserved (insertion order of the dict → JSON array order).
    keys_in_order = [s["key"] for s in scores]
    assert keys_in_order == [
        "pron_score",
        "accuracy_score",
        "fluency_score",
        "completeness_score",
        "prosody_score",
    ]


@pytest.mark.asyncio
async def test_evaluation_result_omits_accuracy_and_completeness_for_roleplay():
    """RolePlay reuses this helper without the extra Azure metrics. accuracy /
    completeness must stay absent (default None → not sent) so the RolePlay card
    keeps its original pron/fluency/prosody (+ grammar/comm) layout untouched."""
    room, pub = _make_room_mock()
    await emit_evaluation_result(
        room,
        pron_score=90,
        fluency_score=80,
        prosody_score=70,
        grammar_score=75,
        comm_score=65,
    )
    scores = _captured_payload(pub)["message"]["data"]["data"]["rawAssessmentResponse"]["scores"]
    keys = {s["key"] for s in scores}
    assert "accuracy_score" not in keys
    assert "completeness_score" not in keys


@pytest.mark.asyncio
async def test_evaluation_skipped_shape():
    room, pub = _make_room_mock()
    await emit_evaluation_skipped(room)
    p = _captured_payload(pub)
    assert p["type"] == "evaluation_message"
    assert p["message"]["type"] == "evaluation.skipped"


@pytest.mark.asyncio
async def test_completed_tasks_shape():
    """RolePlay-side event but parsed by the same iOS event enum.
    Field name must remain "tasks" (NOT "taskIds")."""
    room, pub = _make_room_mock()
    await emit_completed_tasks(room, [1, 2, 3])
    p = _captured_payload(pub)
    assert p["type"] == "completed_tasks"
    assert p["tasks"] == [1, 2, 3]


@pytest.mark.asyncio
async def test_first_user_message_shape():
    room, pub = _make_room_mock()
    await emit_first_user_message(room, "Hello")
    p = _captured_payload(pub)
    assert p["type"] == "first_user_message"
    assert p["text"] == "Hello"
