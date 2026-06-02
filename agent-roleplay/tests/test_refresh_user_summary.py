"""Regression lock for the 2026-06-03 "Home skill scores đều 0" bug.

The LiveKit roleplay agent writes `evaluation_histories` via DIRECT SQL
(`progress_persist.insert_evaluation_history`) — bypassing the REST
`POST /evaluation/roleplay` path that normally fires
`afterEvaluationHistorySaved` → `updateOverallUserSummary` →
`user_evaluation_summaries.dimensions` (the source the Home screen reads
via `getEvaluationSnapshot`). Without an explicit refresh trigger, home
skill scores stayed frozen at the last REST-driven snapshot — typically
all zero for users who only used the LiveKit flow.

Fix: `context_client.refresh_user_summary(user_id)` calls the backend
internal endpoint `POST /internal/evaluation/refresh-user-summary`
(`X-Internal-Key` auth) right after `insert_evaluation_history` in
`_assess_and_broadcast`. Best-effort: failures are caught + logged so a
backend hiccup never blocks the agent.

Lock: source-scan only (matches the rest of this suite's pure-Python
style — no httpx runtime dep needed). If a future refactor drops the
client method, the URL, the call site, or the try/except guard, the
matching assertion fails fast with a pointer at which layer.
"""

from __future__ import annotations

from pathlib import Path


AGENT_DIR = Path(__file__).resolve().parent.parent
CONTEXT_CLIENT_PATH = AGENT_DIR / "context_client.py"


# ── Layer A — client method shape ────────────────────────────────────────


def test_client_method_targets_correct_endpoint() -> None:
    """Locks method signature + URL + JSON body + auth header. Pure
    source-scan so we don't pull `httpx` at test-collection time (the
    rest of this suite is also import-light)."""
    src = CONTEXT_CLIENT_PATH.read_text(encoding="utf-8")
    # Method exists + is async + takes (self, user_id).
    assert "async def refresh_user_summary(self, user_id: str) -> None:" in src
    body = _extract_method(src, "refresh_user_summary")
    # Path matches backend `@Controller('internal/evaluation') @Post('refresh-user-summary')`.
    assert "/learn-pro/v1/internal/evaluation/refresh-user-summary" in body
    # Auth header matches `InternalAgentGuard` (header `X-Internal-Key`).
    assert "X-Internal-Key" in body
    # Body shape matches the DTO field `userId`.
    assert '"userId": user_id' in body
    # POST method (not GET / PATCH).
    assert ".post(" in body
    # Raises on non-2xx so the caller's try/except can log + swallow.
    assert "raise_for_status()" in body


def _extract_method(src: str, name: str) -> str:
    """Return the contiguous body of `async def <name>` until the next
    top-level `async def` / `def ` or end-of-file."""
    needle = f"async def {name}("
    start = src.index(needle)
    rest = src[start + len(needle):]
    # Find next method header (any indent) — locks until end of this method.
    import re

    m = re.search(r"\n    async def |\n    def |\nclass ", rest)
    end = start + len(needle) + (m.start() if m else len(rest))
    return src[start:end]


# ── Layer B — agent_main wires the call into _assess_and_broadcast ───────


def test_agent_main_calls_refresh_after_insert_evaluation_history(
    agent_main_source,
) -> None:
    """In `_assess_and_broadcast`, the refresh call must:
      (1) come AFTER `insert_evaluation_history(...)`
      (2) pass `sess_state.user_id`
      (3) be wrapped in try/except so failures don't break the
          assessment broadcast (user's pronunciation popup still fires)."""
    start = agent_main_source.index("async def _assess_and_broadcast(")
    end = agent_main_source.index("\n    # ── ", start)
    body = agent_main_source[start:end]

    insert_idx = body.index("insert_evaluation_history(")
    refresh_idx = body.index("context_client.refresh_user_summary(")
    assert refresh_idx > insert_idx, (
        "refresh_user_summary must be called AFTER insert_evaluation_history"
    )
    assert "refresh_user_summary(sess_state.user_id)" in body
    # Best-effort guard.
    region = body[refresh_idx - 200 : refresh_idx + 300]
    assert "try:" in region
    assert "except Exception" in region
