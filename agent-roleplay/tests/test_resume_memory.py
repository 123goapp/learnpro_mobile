"""Regression (2026-06-17) — Bug 3: RolePlay Custom (and every profile) did NOT
remember the user's chat history when resuming an unfinished topic.

The agent restored TASK progress (`agentState`) but never reloaded the prior
conversation transcript into the LLM, so on resume it could not continue the
SAME content (names/details the learner already shared) — it only knew which
task to do next. The turn data existed in `progress_roleplay_livekit` but was
never surfaced.

Fix: `progress_persist.get_recent_turns()` loads the prior turns of THIS exact
history row; `agent_main` appends them as a "## CONVERSATION SO FAR" block to
the system prompt on resume (mirrors the Freetalk recent-message approach).

Source-lock (DB + livekit heavy → scan source, like the other roleplay specs).
"""
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent


def _agent_src() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


def _persist_src() -> str:
    return (AGENT_DIR / "progress_persist.py").read_text(encoding="utf-8")


def test_get_recent_turns_queries_progress_table_chronologically():
    src = _persist_src()
    assert "def get_recent_turns(" in src
    assert "FROM progress_roleplay_livekit" in src
    assert '"historyRoleplayId" = %s' in src
    # newest-first fetch then reversed → chronological (oldest → newest)
    assert "ORDER BY sequence DESC" in src
    assert "rows.reverse()" in src


def test_agent_injects_prior_conversation_on_resume():
    src = _agent_src()
    # imported + called with the resolved history-row id (the same row the agent
    # resumes into via get_or_create_history)
    assert "get_recent_turns" in src
    assert "history_id=sess_state.state.history_roleplay_id" in src
    # appended to the system prompt as a resume-memory block
    assert "CONVERSATION SO FAR" in src
    assert "system_prompt +=" in src
    # best-effort: a failure must never block the agent
    assert "[resume-memory]" in src


def test_resume_memory_turn_count_is_env_overridable():
    src = _agent_src()
    assert "_RESUME_MEMORY_MAX_TURNS" in src
    assert 'os.environ.get("RESUME_MEMORY_MAX_TURNS"' in src
