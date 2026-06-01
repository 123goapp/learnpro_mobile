"""Static source-pattern regression tests for `agent_main.py`.

Each assertion guards a production-tuned configuration that's known to
matter:

  - STT pins `use_realtime=True` (else the "STT silent" regression
    from agent-roleplay returns).
  - `sync_transcription=True` keeps text + voice ordered.
  - `close_on_disconnect=False` survives iOS mic toggles.
  - `user_away_timeout >= 600` since iOS keeps mic muted at start.
  - Kickoff fires via `session.generate_reply(instructions=…)` (NOT
    `session.say`).
  - `agent_name="freetalk-agent"` matches backend's FREETALK_AGENT_NAME.
"""

from __future__ import annotations

import re


def test_stt_uses_gpt4o_transcribe_with_detect_language(agent_main_source):
    assert "gpt-4o-transcribe" in agent_main_source
    assert "detect_language=True" in agent_main_source
    # NOTE (2026-06-01, Option 2): a Whisper `prompt=` is sent again, but as a
    # NON-CONVERSATIONAL English VOCABULARY LIST that anchors language toward
    # English (global learners' target language) so short utterances stop
    # transliterating to random scripts. The OLD bilingual GREETING prompt
    # must stay out (it echoed as a phantom turn + matched real speech), but
    # the new vocab-list prompt is paired with is_prompt_echo so its echo is
    # dropped without false-dropping real speech.
    assert "stt_prompt" in agent_main_source
    assert "prompt=stt_prompt" in agent_main_source
    assert "is_prompt_echo" in agent_main_source
    assert "Xin chào, bạn khỏe không?" not in agent_main_source


def test_stt_pins_use_realtime_true(agent_main_source):
    """The same fix we applied across agent-roleplay/learnpath. If this
    drops, the Freetalk session emits zero STT events and the user
    feels the app is dead."""
    assert "use_realtime=True" in agent_main_source


def test_sync_transcription_enabled(agent_main_source):
    assert "sync_transcription=True" in agent_main_source


def test_close_on_disconnect_false(agent_main_source):
    assert "close_on_disconnect=False" in agent_main_source


def test_user_away_timeout_long(agent_main_source):
    m = re.search(r"user_away_timeout\s*=\s*([0-9.]+)", agent_main_source)
    assert m, "user_away_timeout missing — defaults to 15s, too short"
    assert float(m.group(1)) >= 600


def test_min_interruption_words_at_least_3(agent_main_source):
    m = re.search(r"min_interruption_words\s*=\s*(\d+)", agent_main_source)
    assert m
    assert int(m.group(1)) >= 3


def test_audio_only_subscribe(agent_main_source):
    assert "AutoSubscribe.AUDIO_ONLY" in agent_main_source


def test_kickoff_uses_generate_reply(agent_main_source):
    """`session.say` lazy-inits the output sink on iOS and eats the
    first word. We migrated everything to generate_reply earlier; lock
    that here too."""
    assert (
        "session.generate_reply(instructions=kickoff_instructions)"
        in agent_main_source
    )


def test_agent_name_matches_backend_constant(agent_main_source):
    """Backend `FREETALK_AGENT_NAME = 'freetalk-agent'` — if this drifts,
    the LiveKit dispatcher spins up no agent at all for Freetalk rooms."""
    assert 'agent_name="freetalk-agent"' in agent_main_source


def test_persist_user_and_ai_turn_hooks_wired(agent_main_source):
    """STT user turn → persist_user_turn; LLM assistant item → persist_ai_turn.
    Both must be invoked so the chat history is durable across sessions
    (the entire "remember user" feature depends on it)."""
    assert "persist_user_turn(" in agent_main_source
    assert "persist_ai_turn(" in agent_main_source
    # Hook registrations
    assert '@session.on("user_input_transcribed")' in agent_main_source
    assert '@session.on("conversation_item_added")' in agent_main_source


def test_summary_trigger_wired_on_user_turn(agent_main_source):
    """Every 5 user turns we ask backend to refresh the rolling summary
    (cached). If this gets removed, the welcome-back greeting will
    forever reference the FIRST conversation's topics."""
    assert "trigger_summary_if_due" in agent_main_source


def test_exit_time_updated_on_disconnect(agent_main_source):
    """Backend reads exitedAt to compute time-away for the next session.
    Without this stamp, returning users get "still in session" greeting
    (very minor time-away) instead of a proper "welcome back"."""
    assert "participant_disconnected" in agent_main_source
    assert "update_exit_time" in agent_main_source


def test_token_metadata_reads_conversation_id_with_fallbacks(agent_main_source):
    """Backend embeds the conversation id under multiple aliases for
    forward-compat. We must read all of them so a future contract
    change doesn't crash boot."""
    assert "conversationId" in agent_main_source
    assert "conversation_id" in agent_main_source
    # Backward-compat for the legacy lessonId that iOS still sends:
    assert "lessonId" in agent_main_source
    assert "lesson_id" in agent_main_source


def test_context_client_imported_not_direct_postgres(agent_main_source):
    """All DB writes go through the backend HTTP client (FreetalkBackendClient),
    NOT direct psycopg. Catches a future refactor that bypasses backend
    cache invalidation."""
    assert "FreetalkBackendClient" in agent_main_source
    # Negative assertions — bare psycopg / asyncpg usage is forbidden
    assert "import psycopg" not in agent_main_source
    assert "import asyncpg" not in agent_main_source


def test_tts_text_transforms_filter_markdown_and_emoji(agent_main_source):
    """LLM occasionally emits *asterisks* or 🎉 emoji — both sound
    awful through TTS. Lock both filters."""
    assert "filter_markdown" in agent_main_source
    assert "filter_emoji" in agent_main_source
