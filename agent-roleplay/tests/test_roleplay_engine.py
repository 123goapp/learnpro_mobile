"""State machine regression tests for the roleplay engine.

Bugs we guard against:
  - task numbering / completion logic drift
  - completion_percentage not reflecting completed_task_count
  - resume-state round-trip losing tasks or completion state
"""

from __future__ import annotations

import time

import pytest

from roleplay_engine import RoleplayProfileType, RoleplayState, TaskState


def _make_state(num_tasks=3) -> RoleplayState:
    return RoleplayState(
        roleplay_id=1,
        profile=RoleplayProfileType.ROLEPLAY,
        scenario_name="Test scenario",
        ai_persona="Friend",
        user_role="You",
        context="Test",
        opening_line="Hi",
        duration_min=5,
        tasks=[
            TaskState(task_order=i + 1, task_id=i + 1, title=f"T{i+1}",
                      content=f"task {i+1}", example=f"ex{i+1}")
            for i in range(num_tasks)
        ],
    )


def test_initial_state_no_tasks_done():
    s = _make_state()
    assert s.completed_task_count == 0
    assert not s.all_tasks_completed
    assert not s.is_finished
    assert s.completion_percentage == 0


def test_mark_one_task_completed():
    s = _make_state()
    assert s.mark_task_completed(1) is True
    assert s.completed_task_count == 1
    assert not s.all_tasks_completed
    assert s.completion_percentage == pytest.approx(33, abs=1)


def test_mark_already_completed_task_is_idempotent():
    s = _make_state()
    assert s.mark_task_completed(2) is True
    assert s.mark_task_completed(2) is False  # already done
    assert s.completed_task_count == 1


def test_mark_nonexistent_task_returns_false():
    s = _make_state()
    assert s.mark_task_completed(99) is False
    assert s.completed_task_count == 0


def test_all_completed_state():
    s = _make_state()
    for i in (1, 2, 3):
        s.mark_task_completed(i)
    assert s.all_tasks_completed
    assert s.completion_percentage == 100


def test_completed_task_orders_in_order():
    s = _make_state()
    s.mark_task_completed(2)
    s.mark_task_completed(1)
    s.mark_task_completed(3)
    # The order of "completed_task_orders" must match task_order ASC so iOS
    # progress chips fill left-to-right regardless of completion order.
    assert s.completed_task_orders == [1, 2, 3]


def test_resume_round_trip_preserves_completion():
    s = _make_state()
    s.mark_task_completed(1)
    s.mark_task_completed(2)
    d = s.to_dict()
    restored = RoleplayState.from_dict(d)
    assert restored.completed_task_count == 2
    assert restored.completed_task_orders == [1, 2]
    assert restored.scenario_name == s.scenario_name
    assert restored.profile == s.profile
    assert len(restored.tasks) == 3
    # Tasks 1 and 2 should remain marked completed.
    assert restored.tasks[0].completed is True
    assert restored.tasks[1].completed is True
    assert restored.tasks[2].completed is False


def test_resume_resets_session_runtime_clock_and_finished_flag():
    """Bug 2026-06-20 (re-entry kẹt): started_at + is_finished are per-SESSION
    runtime flags, NOT durable progress. A prior session that timed out at 2/3
    tasks persisted started_at (old) + is_finished=True into agentState. Restoring
    them broke re-entry: the stale started_at made time_remaining_seconds≈0 — which
    switches OFF end_roleplay's "block early end while >60s left" guard so the agent
    ends the still-incomplete roleplay at the first wrap-up attempt — and
    is_finished=True killed the _time_watcher (no auto wrap-up). Resume must reset
    BOTH while KEEPING the durable task progress."""
    s = _make_state()
    s.mark_task_completed(1)
    s.mark_task_completed(2)
    # Simulate the persisted prior session: started long ago + flagged finished.
    s.started_at = time.time() - 10_000
    s.is_finished = True
    d = s.to_dict()
    # The bad runtime values ARE in the serialized blob (what the DB stores).
    assert d["is_finished"] is True
    assert d["started_at"] == pytest.approx(s.started_at)

    restored = RoleplayState.from_dict(d)
    # Runtime flags reset → fresh full time window + watcher alive again.
    assert restored.is_finished is False
    assert restored.time_remaining_seconds == pytest.approx(
        restored.duration_min * 60, abs=2
    )
    assert restored.time_remaining_seconds > 60  # end_roleplay early-end guard re-armed
    # Durable progress preserved: tasks 1+2 still done, task 3 still pending.
    assert restored.completed_task_orders == [1, 2]
    assert restored.tasks[2].completed is False


def test_profile_types_match_backend_enum():
    """iOS receives `typeLearning` from backend's roleplay row. The enum
    values must match exactly because the agent dispatches profile based
    on this string."""
    assert RoleplayProfileType.LEARNING.value == "LEARNING"
    assert RoleplayProfileType.ROLEPLAY.value == "ROLEPLAY"
    assert RoleplayProfileType.CUSTOM.value == "CUSTOM"
