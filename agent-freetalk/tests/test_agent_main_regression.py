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


# ── Bug 3: per-user Tutor language (responseLanguage) ────────────────


def test_reads_response_language_from_user_block(agent_main_source):
    """Base fix: the agent must read the per-user Tutor-language
    (`profile.responseLanguage`, surfaced as user.responseLanguage) and
    fall back to nativeLanguage. If this drops, Freetalk reverts to
    ALWAYS teaching in nativeLanguage regardless of the user setting."""
    assert 'user_block.get("responseLanguage")' in agent_main_source
    # Falls back to native_language when unset (old profiles unchanged).
    assert re.search(
        r'response_language\s*=\s*\(\s*\n?\s*str\(user_block\.get\("responseLanguage"\)'
        r'.*?\)\s*\.strip\(\)\s*or\s*native_language',
        agent_main_source,
        re.DOTALL,
    ), "response_language must default to native_language"


def test_response_language_passed_to_both_builders(agent_main_source):
    """Both the system prompt AND the kickoff greeting must speak the
    tutor language — not just one of them."""
    # build_freetalk_prompt receives it.
    assert re.search(
        r"build_freetalk_prompt\(.*?response_language\s*=",
        agent_main_source,
        re.DOTALL,
    )
    # build_kickoff_instructions receives it.
    assert re.search(
        r"build_kickoff_instructions\(.*?response_language\s*=",
        agent_main_source,
        re.DOTALL,
    )


def test_live_lang_switch_poller_wired(agent_main_source):
    """Part B: a background task re-fetches the freetalk context on an
    interval and, when responseLanguage changes mid-session, rebuilds the
    prompt and applies it LIVE via the livekit-agents 1.x coroutine
    `agent.update_instructions(...)`. The current turn finishes in the old
    language; the next turn switches."""
    # A polling task is created and re-fetches context.
    assert "asyncio.create_task(" in agent_main_source
    assert "get_freetalk_context(" in agent_main_source
    # Interval is env-tunable (defaults to 5s).
    assert "FREETALK_LANG_POLL_INTERVAL_S" in agent_main_source
    # The verified live-update API is awaited on change.
    assert re.search(
        r"await\s+agent\.update_instructions\(", agent_main_source
    ), "must apply the new prompt via the awaited update_instructions API"
    # The prompt is rebuilt with the NEW tutor language.
    assert "_rebuild_system_prompt(" in agent_main_source


def test_live_lang_switch_poller_cancelled_on_shutdown(agent_main_source):
    """The poller must be cancelled cleanly on session shutdown so it
    never leaks past a disconnect."""
    assert "add_shutdown_callback(" in agent_main_source
    assert ".cancel()" in agent_main_source


def test_live_lang_switch_poller_is_best_effort(agent_main_source):
    """A transient backend hiccup during polling must NEVER crash the live
    session — failures are swallowed + logged, CancelledError re-raised."""
    assert "except asyncio.CancelledError" in agent_main_source
    assert "raise" in agent_main_source
