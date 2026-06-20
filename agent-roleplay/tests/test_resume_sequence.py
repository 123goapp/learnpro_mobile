"""Regression (2026-06-19) — RolePlay resume: turn `sequence` restarted at 0.

On resume the agent reuses the SAME `history_roleplay_livekit` row, but
SessionState reset `turn_sequence = 0`, so new turns re-used the prior session's
sequence numbers. The FE sorts the RolePlay transcript by `sequence`
(LessonDetailViewModel:1828/1851), so colliding sequences interleave old + new
turns → the conversation looks jumbled / messages appear lost on re-entry.

Fix: `progress_persist.get_max_sequence()` returns the highest persisted
sequence for the row; `agent_main` seeds `turn_sequence` from it so numbering
CONTINUES (fresh / post-reset row → 0).

(Note: the PRIMARY "mất tin nhắn khi vào lại" cause is the backend getProgress
pagination default limit=10 — fixed in GetProgressDto. This agent fix hardens the
sequence integrity the FE sort depends on.)

Source-lock (DB heavy → scan source, like the other roleplay specs).
"""
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent


def _persist_src() -> str:
    return (AGENT_DIR / "progress_persist.py").read_text(encoding="utf-8")


def _agent_src() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


def test_get_max_sequence_queries_max_for_history_row():
    src = _persist_src()
    assert "def get_max_sequence(" in src
    assert "MAX(sequence)" in src
    assert "FROM progress_roleplay_livekit" in src
    assert '"historyRoleplayId" = %s' in src


def test_agent_seeds_turn_sequence_from_max_on_resume():
    src = _agent_src()
    # imported + used to seed turn_sequence — NOT a bare unconditional reset to 0
    assert "get_max_sequence" in src
    assert 'self.turn_sequence = get_max_sequence(db_cfg, history["id"])' in src
