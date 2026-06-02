"""Regression lock for the 2026-06-01 "resumed topic disappears" bug.

What happened:
  The disconnect handler discards a Freetalk conversation that "never took
  off" so the iOS "Gần đây" list stays clean (Tasks #67/#68/#70). The gate
  was `total_user_turns_this_session < 2`. But that counter tracks ONLY the
  CURRENT session's turns — it does NOT include prior persisted history.

  So: re-enter an EXISTING topic (with many past turns) → say just 1 turn →
  exit. `total_user_turns_this_session == 1 < 2` → `delete_conversation`
  nuked the ENTIRE topic, prior history and all. The topic vanished from
  the history list.

Fix (locked here):
  Only discard a BRAND-NEW conversation — one that had ZERO persisted
  history when the session began. Backend signals this as
  `isFirstSession` (== `recentMessages.length === 0`). The handler now
  guards `sess_state.is_first_session AND turns < threshold`. A RESUMED
  topic is always kept, no matter how few turns this session added.

Style: source-pattern lock (read agent_main.py and assert the fix-pattern
survives a future refactor) — mirrors test_agent_main_regression.py.
"""

from __future__ import annotations

import ast


def _func_source(src: str, name: str) -> str:
    tree = ast.parse(src)
    for node in ast.walk(tree):
        if isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef)) and node.name == name:
            seg = ast.get_source_segment(src, node)
            if seg:
                return seg
    raise AssertionError(f"function {name!r} not found in agent_main.py")


def test_session_state_captures_is_first_session(agent_main_source):
    """SessionState must record whether the conversation was brand-new at
    session start, sourced from the backend's isFirstSession flag."""
    assert "self.is_first_session = bool(" in agent_main_source
    assert 'get("isFirstSession")' in agent_main_source


def test_discard_only_when_first_session(agent_main_source):
    """The discard branch must require BOTH first-session AND under-threshold.
    A resumed topic (is_first_session False) must never reach delete."""
    src = _func_source(agent_main_source, "_on_participant_disconnected")
    # The guard must AND the first-session flag with the turn-count check.
    assert "sess_state.is_first_session" in src, (
        "discard must be gated on is_first_session so resumed topics survive"
    )
    assert "total_user_turns_this_session < DISCARD_THRESHOLD" in src
    # The first-session flag must come BEFORE the delete call (it gates it).
    flag_idx = src.index("sess_state.is_first_session")
    delete_idx = src.index("client.delete_conversation(")
    assert flag_idx < delete_idx, (
        "is_first_session guard must precede (gate) the delete_conversation call"
    )


def test_discard_still_deletes_brand_new_dead_sessions(agent_main_source):
    """The discard behavior itself must remain for genuinely brand-new,
    sub-threshold sessions — we only narrowed it, didn't remove it."""
    src = _func_source(agent_main_source, "_on_participant_disconnected")
    assert "DISCARD_THRESHOLD = 2" in src
    assert "client.delete_conversation(sess_state.conversation_id)" in src
