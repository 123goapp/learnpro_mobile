"""Regression lock (2026-06-11) — Bug 3 [RolePlay resume].

Vào lại topic học dở phải HỌC TIẾP (AI nhớ task đã xong), KHÔNG bắt đầu lại task 1.
State đã khôi phục từ agentState (sẵn có); fix nằm ở: (a) prompt build nhận
`completed_task_orders` + đánh dấu [ALREADY COMPLETED] + section RESUMING;
(b) agent_main truyền completed orders vào prompt; (c) kickoff resume nêu rõ
task đã xong + task kế.
"""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AGENT_MAIN = (ROOT / "agent_main.py").read_text(encoding="utf-8")

from profiles import scenario_roleplay, lesson_roleplay  # noqa: E402

_CTX = {
    "roleplay": {
        "roleAI": "Mike",
        "roleLearner": "a tourist",
        "scenario": "Lost in NYC",
        "name": "Asking for Directions",
        "openingLine": "Hey, need help?",
        "tasks": [
            {"taskOrder": 1, "title": "Ask station", "content": "Ask where the station is", "example": "Where is it?"},
            {"taskOrder": 2, "title": "Confirm", "content": "Confirm directions", "example": "So left then right?"},
            {"taskOrder": 3, "title": "Thank", "content": "Thank and leave", "example": "Thanks!"},
        ],
    },
    "curated": {},
    "user": {"nativeLanguage": "Vietnamese"},
}


class TestScenarioResume:
    def test_fresh_has_no_resume_block(self):
        p = scenario_roleplay.build_prompt(_CTX, learner_name="Linh")
        assert "RESUMING" not in p
        assert "ALREADY COMPLETED" not in p

    def test_resume_marks_completed_and_adds_section(self):
        p = scenario_roleplay.build_prompt(_CTX, learner_name="Linh", completed_task_orders=[1, 2])
        assert "RESUMING — CONTINUE, DO NOT RESTART" in p
        assert "Task 1: Ask station — Ask where the station is [ALREADY COMPLETED ✓]" in p
        assert "ALREADY COMPLETED: Task 1, Task 2" in p
        # task kế chưa xong = Task 3
        assert "toward Task 3" in p


class TestLessonResume:
    _LCTX = {**_CTX, "parentLesson": {"lesson": {"title": "Unit 1", "level": "A1", "contents": []}}}

    def test_resume_marks_completed(self):
        p = lesson_roleplay.build_prompt(self._LCTX, learner_name="Linh", completed_task_orders=[1])
        assert "RESUMING — CONTINUE, DO NOT RESTART" in p
        assert "[ALREADY COMPLETED ✓]" in p
        assert "toward Task 2" in p


class TestAgentMainWiring:
    def test_passes_completed_orders_to_both_profiles(self):
        assert "_completed_orders = sess_state.state.completed_task_orders" in AGENT_MAIN
        assert "completed_task_orders=_completed_orders" in AGENT_MAIN

    def test_kickoff_resume_lists_completed_and_next(self):
        assert "Already completed: {_done_str}" in AGENT_MAIN
        assert "do NOT re-ask completed tasks" in AGENT_MAIN
