"""Source-lock: token-usage instrumentation wired into THIS agent (2026-06-20).

HANDOFF_LEARNPRO_token_usage_instrument.md PHẦN 3 (kiến trúc B). Pins that the
agent (a) collects LiveKit metrics for the whole session and (b) POSTs the
aggregate ONCE on shutdown via `post_token_usage` — with payload keys that
match the backend DTO (camelCase) and UsageSummary field names verified in
livekit-agents 1.5.15. Scans source text (no import) so livekit need not be
installed. Generic across the 5 agents via the directory name → feature.
"""

from __future__ import annotations

from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent
FEATURE = AGENT_DIR.name.replace("agent-", "")
MAIN = (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
CLIENT = (AGENT_DIR / "context_client.py").read_text(encoding="utf-8")


def test_collects_session_metrics():
    assert "metrics.UsageCollector()" in MAIN
    assert '@session.on("metrics_collected")' in MAIN
    assert ".collect(ev.metrics)" in MAIN
    assert "MetricsCollectedEvent" in MAIN


def test_posts_once_on_shutdown():
    assert ".post_token_usage(" in MAIN
    assert "ctx.add_shutdown_callback(_persist_token_usage)" in MAIN
    assert "get_summary()" in MAIN


def test_payload_feature_and_camelcase_keys_match_dto():
    assert f'"feature": "{FEATURE}"' in MAIN
    assert '"kind": "agent"' in MAIN  # v3: agent rows are multi-dimension
    # payload keys (camelCase) ↔ RecordTokenUsageDto (PHẦN 2.1)
    for key in [
        '"userId"',
        '"llmModel"',
        '"llmPromptTokens"',
        '"llmCompletionTokens"',
        '"llmCachedTokens"',
        '"ttsCharacters"',
        '"sttAudioSeconds"',
    ]:
        assert key in MAIN, f"missing payload key {key}"
    # UsageSummary fields (verified present in 1.5.15)
    for field in [
        '"llm_prompt_tokens"',
        '"tts_characters_count"',
        '"stt_audio_duration"',
    ]:
        assert field in MAIN, f"missing UsageSummary field {field}"


def test_client_post_token_usage_best_effort():
    assert "async def post_token_usage(" in CLIENT
    assert "/learn-pro/v1/internal/token-usage" in CLIENT
    assert "X-Internal-Key" in CLIENT
    assert "self.internal_key" in CLIENT
    # swallow errors → never block the agent shutdown path
    assert "except Exception" in CLIENT
