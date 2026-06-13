"""Cost regression (2026-06-13): cap chat history sent to the LLM per turn.

input >> output for the conversation agents (the large system prompt is resent
every turn). Capping history bounds the dominant input cost on long sessions,
while ChatContext.truncate ALWAYS keeps the system-prompt prefix at the front so
OpenAI prompt caching of that static block stays intact. Generous default →
short/step-based lessons never trim (no behaviour change).
"""

from __future__ import annotations

from pathlib import Path

AGENT_MAIN = (Path(__file__).resolve().parent.parent / "agent_main.py").read_text(
    encoding="utf-8"
)


def test_history_cap_constant_env_overridable():
    assert "_LLM_HISTORY_MAX_ITEMS" in AGENT_MAIN
    assert 'os.environ.get("LLM_HISTORY_MAX_ITEMS"' in AGENT_MAIN


def test_on_user_turn_completed_truncates_history():
    assert "async def on_user_turn_completed(self, turn_ctx, new_message)" in AGENT_MAIN
    assert "turn_ctx.truncate(max_items=_LLM_HISTORY_MAX_ITEMS)" in AGENT_MAIN
