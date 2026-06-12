"""Regression lock (2026-06-12) — end_roleplay KHÔNG được kết thúc sớm.

Bug: LearnPath lesson 2, user xong Học tập + Nói, RolePlay AI nói "Goodbye" khi
MỚI 2/3 task → history_roleplay_livekit completionStatus=true nhưng pct=67 →
tab RolePlay 67% → lesson KHÔNG Done trên Home; vào lại tạo phiên mới (AI restart).

Fix: end_roleplay guard — nếu CHƯA xong hết task VÀ còn thời gian (>60s) → trả
`status=not_finished` + instruction, KHÔNG emit lesson.completed, đẩy LLM tiếp tục
moi task còn lại.
"""
from __future__ import annotations

from pathlib import Path

AGENT_MAIN = (Path(__file__).resolve().parent.parent / "agent_main.py").read_text(
    encoding="utf-8"
)


class TestEndRoleplayGuard:
    def test_guard_blocks_early_end(self):
        # Guard nằm trong end_roleplay, TRƯỚC khi compose summary / emit completed.
        assert "not s.all_tasks_completed and s.time_remaining_seconds > 60" in AGENT_MAIN
        assert '"status": "not_finished"' in AGENT_MAIN

    def test_guard_before_summary_compose(self):
        idx_guard = AGENT_MAIN.index('"status": "not_finished"')
        idx_summary = AGENT_MAIN.index("Compose the iOS-shape evaluation payload")
        # guard phải nằm TRƯỚC đoạn compose summary (chặn sớm, không persist).
        assert idx_guard < idx_summary

    def test_guard_pushes_next_task(self):
        assert "DO NOT end yet" in AGENT_MAIN
        assert "until ALL tasks are completed" in AGENT_MAIN


class TestSafetyNetNoEarlyEnd:
    """Regression lock (2026-06-12 #1a) — safety-net `_force_end_from_text`
    (khi LLM viết JSON end-as-text thay vì tool call) PHẢI có CÙNG guard
    all_tasks_completed như `end_roleplay`, nếu không sẽ emit lesson.completed
    ở 2/3 task → pop màn Kết quả sớm. QUY TẮC: mọi đường kết thúc dùng chung guard.
    """

    def test_safety_net_has_all_tasks_guard(self):
        idx_fn = AGENT_MAIN.index("async def _force_end_from_text")
        idx_emit = AGENT_MAIN.index("emit_lesson_completed", idx_fn)
        body = AGENT_MAIN[idx_fn:idx_emit]
        # Guard all_tasks_completed + time>60 phải nằm TRƯỚC khi emit lesson.completed.
        assert "not s.all_tasks_completed and s.time_remaining_seconds > 60" in body
        assert "suppressed early end" in body

    def test_safety_net_guard_before_setting_triggered(self):
        idx_fn = AGENT_MAIN.index("async def _force_end_from_text")
        idx_guard = AGENT_MAIN.index("suppressed early end", idx_fn)
        idx_triggered = AGENT_MAIN.index("sess.roleplay_end_triggered = True", idx_fn)
        # Guard return SỚM trước khi set roleplay_end_triggered → end thật sau vẫn chạy.
        assert idx_guard < idx_triggered
