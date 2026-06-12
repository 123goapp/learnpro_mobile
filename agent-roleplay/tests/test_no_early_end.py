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
