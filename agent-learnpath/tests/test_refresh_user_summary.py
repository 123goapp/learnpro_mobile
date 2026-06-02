"""Regression lock for the 2026-06-03 "Home skill scores đều 0" bug — Tab 1.

Same class as the agent-roleplay fix: `agent-learnpath` writes
`evaluation_histories` via DIRECT SQL (`progress_persist.insert_evaluation_history`)
inside `_assess_and_broadcast`, bypassing the REST `POST /evaluation/learning`
path that normally fires `afterEvaluationHistorySaved` →
`updateOverallUserSummary` → `user_evaluation_summaries.dimensions`.
Without the explicit refresh call, the Home-screen skill scores stay
frozen at the last REST-driven snapshot — typically all zero for users
who only used the LiveKit Tab 1 flow.

Fix: `context_client.refresh_user_summary(user_id)` POSTs to the backend
internal endpoint right after `insert_evaluation_history` in the Azure-
pronunciation path. Best-effort: failures are caught + logged so a
backend hiccup never blocks the agent's assessment broadcast.

Pure source-scan (matches the rest of this suite's import-light style).
"""

from __future__ import annotations

from pathlib import Path


AGENT_DIR = Path(__file__).resolve().parent.parent
CONTEXT_CLIENT_PATH = AGENT_DIR / "context_client.py"


def _extract_method(src: str, name: str) -> str:
    needle = f"async def {name}("
    start = src.index(needle)
    rest = src[start + len(needle):]
    import re

    m = re.search(r"\n    async def |\n    def |\nclass ", rest)
    end = start + len(needle) + (m.start() if m else len(rest))
    return src[start:end]


def test_client_method_targets_correct_endpoint() -> None:
    src = CONTEXT_CLIENT_PATH.read_text(encoding="utf-8")
    assert "async def refresh_user_summary(self, user_id: str) -> None:" in src
    body = _extract_method(src, "refresh_user_summary")
    assert "/learn-pro/v1/internal/evaluation/refresh-user-summary" in body
    assert "X-Internal-Key" in body
    assert '"userId": user_id' in body
    assert ".post(" in body
    assert "raise_for_status()" in body


def test_agent_main_calls_refresh_after_insert_evaluation_history(
    agent_main_source,
) -> None:
    """In `_assess_and_broadcast`, the refresh call must:
      (1) come AFTER `insert_evaluation_history(...)`
      (2) pass `sess_state.user_id`
      (3) be wrapped in try/except so failures don't break the
          assessment broadcast (user's pronunciation popup still fires)."""
    start = agent_main_source.index("async def _assess_and_broadcast(")
    # Find a reasonable bound for the function body.
    end_candidates = [
        agent_main_source.find("\n    # ── ", start),
        agent_main_source.find("\n    @session.on(", start),
        agent_main_source.find("\n    async def ", start + 30),
    ]
    end_candidates = [c for c in end_candidates if c > start]
    end = min(end_candidates) if end_candidates else len(agent_main_source)
    body = agent_main_source[start:end]

    insert_idx = body.index("insert_evaluation_history(")
    refresh_idx = body.index("context_client.refresh_user_summary(")
    assert refresh_idx > insert_idx, (
        "refresh_user_summary must be called AFTER insert_evaluation_history"
    )
    assert "refresh_user_summary(sess_state.user_id)" in body
    region = body[refresh_idx - 200 : refresh_idx + 300]
    assert "try:" in region
    assert "except Exception" in region
