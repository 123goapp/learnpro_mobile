"""LiveKit data-channel event emitters with EXACT shapes expected by iOS FE.

Reference: docs/AGENT_CONTRACT.md §2.
DO NOT change field names/casing.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from livekit import rtc

log = logging.getLogger("agent.events")


async def publish_json(room: rtc.Room, payload: dict[str, Any], *, reliable: bool = True) -> None:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    try:
        await room.local_participant.publish_data(
            payload=data,
            reliable=reliable,
        )
        log.debug("Published event: %s", payload.get("type"))
    except Exception as e:  # noqa: BLE001
        log.exception("Failed to publish event %s: %s", payload.get("type"), e)


# === §2.1 lesson.completed ===

async def emit_lesson_completed(room: rtc.Room, message: str) -> None:
    await publish_json(
        room,
        {
            "type": "lesson.completed",
            "message": message,
        },
    )


# === §2.2 lesson.progress ===

async def emit_lesson_progress(
    room: rtc.Room,
    *,
    completed_steps: int,
    total_steps: int,
    percent: float,
    progress_id: int | None,
    step_type: str | None,
) -> None:
    payload: dict[str, Any] = {
        "type": "lesson.progress",
        "completedSteps": int(completed_steps),
        "totalSteps": int(total_steps),
        "percent": float(percent),
    }
    if progress_id is not None:
        payload["progressId"] = int(progress_id)
    if step_type is not None:
        payload["stepType"] = step_type
    await publish_json(room, payload)


# === §2.3 completed_tasks ===

async def emit_completed_tasks(room: rtc.Room, task_orders: list[int]) -> None:
    await publish_json(
        room,
        {
            "type": "completed_tasks",
            "tasks": [int(t) for t in task_orders],
        },
    )


# === §2.4 evaluation_message — pronunciation result ===

def _build_eval_result_payload(scores: dict[str, int]) -> dict[str, Any]:
    """Wrap Azure score in the deeply-nested shape iOS expects.

    iOS path: json.message.data.data.rawAssessmentResponse.scores[]
    Allowed keys: pron_score, fluency_score, prosody_score, grammar_score, comm_score.
    """
    score_arr = [{"key": k, "score": int(v)} for k, v in scores.items()]
    return {
        "type": "evaluation_message",
        "message": {
            "type": "evaluation.result",
            "data": {
                "data": {
                    "rawAssessmentResponse": {
                        "scores": score_arr,
                    },
                },
            },
        },
    }


async def emit_evaluation_result(
    room: rtc.Room,
    *,
    pron_score: int,
    fluency_score: int = 0,
    prosody_score: int = 0,
    accuracy_score: int | None = None,
    completeness_score: int | None = None,
    grammar_score: int | None = None,
    comm_score: int | None = None,
) -> None:
    # pron_score is the headline (iOS maps it to ScoreModel.total). The remaining
    # keys become skill rows in display order. accuracy / completeness are Azure
    # metrics surfaced only when the caller passes them (Tab 1 Learning + Demo);
    # callers that don't (RolePlay) keep the original pron/fluency/prosody set.
    scores: dict[str, int] = {"pron_score": pron_score}
    if accuracy_score is not None:
        scores["accuracy_score"] = accuracy_score
    scores["fluency_score"] = fluency_score
    if completeness_score is not None:
        scores["completeness_score"] = completeness_score
    scores["prosody_score"] = prosody_score
    # Omit grammar / communication entirely when not scored (Tab 1 Learning + Demo
    # do not compute them). iOS iterates scores[] and skips keys it doesn't find, so
    # the FE shows only the components present instead of blank/zero rows.
    if grammar_score is not None:
        scores["grammar_score"] = grammar_score
    if comm_score is not None:
        scores["comm_score"] = comm_score
    await publish_json(room, _build_eval_result_payload(scores))


# === §2.5 evaluation_message — skipped ===

async def emit_evaluation_skipped(room: rtc.Room) -> None:
    await publish_json(
        room,
        {
            "type": "evaluation_message",
            "message": {"type": "evaluation.skipped"},
        },
    )


# === §2.6/2.7 silent events (debug/observability — iOS ignores) ===

async def emit_agent_state(room: rtc.Room, state: dict[str, Any]) -> None:
    await publish_json(room, {"type": "agent.state", **state}, reliable=False)


async def emit_first_user_message(room: rtc.Room, text: str) -> None:
    await publish_json(
        room,
        {"type": "first_user_message", "text": text},
        reliable=False,
    )
