"""Regression locks for the LiveTranslate production worker.

Style: source-pattern lock (read `agent_main.py` / `config.py` /
`context_client.py` as text and assert the load-bearing wiring survives a
future refactor) — mirrors agent-freetalk's regression tests.

Three things MUST never silently drift:

  1. The LiveKit data-message protocol (the 5 exact `type` strings) — iOS
     `LiveTranslateMessage` decodes these verbatim. Renaming any one of them
     is an FE-breaking change (FE-impact must stay 0).
  2. Languages + the TRANSLATE conversation id come from dispatch metadata,
     never hard-coded — so the backend's per-session src/tgt actually drive
     the interpreter.
  3. Each turn is persisted (source→user, translation→ai) to the shared
     internal Freetalk endpoint, best-effort.

Plus: the worker registers under `agent_name="translate-agent"`, matching the
backend dispatch constant — without this the explicit dispatch never routes a
translate room here.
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


# ─── 1. Data-message protocol (iOS contract — DO NOT RENAME) ─────────────

EXPECTED_MESSAGE_TYPES = [
    "transcript",
    "translation_partial",
    "translation",
    "translation_failed",
    "tts_skipped",
]


def test_all_five_ios_message_types_present(agent_main_source):
    """Every one of the 5 data-message `type` strings iOS parses must appear
    verbatim. Renaming any is an FE-breaking change."""
    for t in EXPECTED_MESSAGE_TYPES:
        assert f'"type": "{t}"' in agent_main_source, (
            f'data-message type "{t}" missing — iOS LiveTranslateMessage '
            f"decodes it verbatim; renaming breaks the FE contract"
        )


def test_messages_carry_seq_for_correlation(agent_main_source):
    """transcript / partial / final all carry `seq` so iOS can correlate a
    source utterance with its streaming + final translation."""
    src = agent_main_source
    # transcript publish includes seq + text
    assert '"type": "transcript"' in src and '"seq": dd.seq' in src
    # streaming + final translation carry the same per-turn seq
    assert '"type": "translation_partial"' in src
    assert '"type": "translation"' in src


# ─── 2. Languages + conversation id from dispatch metadata ───────────────


def test_languages_resolved_from_metadata(agent_main_source):
    """src/tgt must be picked from dispatch metadata (with the 3 alias keys
    each), falling back to config defaults — never hard-coded."""
    src = _func_source(agent_main_source, "entrypoint")
    assert '"src_lang", "source_language", "sourceLanguage"' in src
    assert '"tgt_lang", "target_language", "targetLanguage"' in src
    assert "default=cfg.default_src_lang" in src
    assert "default=cfg.default_tgt_lang" in src


def test_conversation_id_resolved_from_metadata(agent_main_source):
    """The TRANSLATE conversation id comes from dispatch metadata so each turn
    persists to the right FreetalkHistory row."""
    src = _func_source(agent_main_source, "entrypoint")
    assert '"conversationId", "conversation_id"' in src


def test_stt_language_pinned_to_source(agent_main_source):
    """Whisper STT must be pinned to the resolved source language — batch
    whisper-1 with a language pin is what gives sentence-complete source
    transcripts to translate."""
    src = _func_source(agent_main_source, "entrypoint")
    assert "lk_openai.STT(model=cfg.stt_model, language=src)" in src


# ─── 3. Per-turn persistence (source→user, translation→ai) ───────────────


def test_persist_maps_source_to_user_and_translation_to_ai(agent_main_source):
    """Source utterance persists as userType=user; translation as userType=ai
    — matching the shared progress_freetalk semantics."""
    src = agent_main_source
    assert '_persist(dd.seq, "user", cleaned)' in src
    assert '_persist(seq, "ai", full_translation)' in src


def test_persist_is_fire_and_forget(agent_main_source):
    """Persistence must never block the live pipeline — fire-and-forget via
    asyncio.create_task on the best-effort backend client."""
    src = _func_source(agent_main_source, "entrypoint")
    persist = src[src.index("def _persist"):src.index("async def translator_worker")]
    assert "asyncio.create_task(" in persist
    assert "client.add_message(" in persist


def test_persist_guards_empty_conversation_and_text(agent_main_source):
    """No conversation id (id=0) or empty text → skip persistence, don't POST
    junk to the backend."""
    src = _func_source(agent_main_source, "entrypoint")
    assert "if not conversation_id or not text:" in src


# ─── 4. Worker registration matches backend dispatch constant ────────────


def test_registers_as_translate_agent(agent_main_source):
    """WorkerOptions must register agent_name='translate-agent' so the
    backend's createDispatchOnce routes translate rooms to this worker."""
    src = _func_source(agent_main_source, "main")
    assert 'agent_name="translate-agent"' in src
    assert "prewarm_fnc=prewarm" in src
    assert "entrypoint_fnc=entrypoint" in src


# ─── 5. Config / client wiring ───────────────────────────────────────────


def test_config_pins_demo_model_stack(config_source):
    """The model stack chosen for stable, low-cost sentence-complete
    translation must remain the default (ENV-overridable)."""
    assert 'stt_model: str = "whisper-1"' in config_source
    # 2026-06-16: dịch LLM gpt-4o-mini → gpt-4.1-mini (TTS giữ gpt-4o-mini-tts)
    assert 'llm_model: str = "gpt-4.1-mini"' in config_source
    assert 'tts_model: str = "gpt-4o-mini-tts"' in config_source


def test_client_posts_to_shared_freetalk_internal_endpoint(context_client_source):
    """Turns persist via the EXISTING internal Freetalk message endpoint —
    additive reuse, no new table/route (FE-impact 0)."""
    assert "/learn-pro/v1/internal/freetalk/conversations/" in context_client_source
    assert '"X-Internal-Key"' in context_client_source


# ─── 6. Content-based history title (mirror agent-freetalk) ───────────────


def test_client_exposes_trigger_summary_initial(context_client_source):
    """The client must expose `trigger_summary_initial` so the worker can ask
    the backend to LLM-generate a content title — the same mechanism Freetalk
    uses to replace its placeholder name."""
    assert "async def trigger_summary_initial(" in context_client_source


def test_summary_initial_hits_shared_internal_route_with_userid(context_client_source):
    """summary-initial must POST to the SAME type-agnostic internal Freetalk
    route Freetalk uses, with `userId` so the backend can resolve native lang.
    Reusing the existing endpoint keeps the fix additive (FE-impact 0)."""
    src = _func_source(context_client_source, "trigger_summary_initial")
    assert "/learn-pro/v1/internal/freetalk/conversations/" in src
    assert "/summary-initial" in src
    assert 'params={"userId": user_id}' in src


def test_summary_initial_is_best_effort(context_client_source):
    """A title-generation hiccup must NEVER crash the interpreter pipeline —
    the call swallows exceptions and returns None."""
    src = _func_source(context_client_source, "trigger_summary_initial")
    assert "except Exception" in src
    assert "return None" in src


def test_worker_triggers_content_title_after_source_turns(agent_main_source):
    """The worker must fire `trigger_summary_initial` after enough SOURCE
    turns persist, so the placeholder 'Phiên dịch HH:mm' gets replaced by an
    LLM content title — fire-and-forget so it never blocks the pipeline."""
    src = _func_source(agent_main_source, "entrypoint")
    assert "client.trigger_summary_initial(conversation_id, user_id)" in src
    # Fired from the user-turn (STT) path, gated, fire-and-forget.
    assert "_trigger_summary_initial_if_due()" in src
    assert "asyncio.create_task(" in src


def test_content_title_gate_is_env_overridable(agent_main_source):
    """The source-turn gate before titling is ENV-overridable so it can be
    tuned without a rebuild (mirrors Freetalk's FREETALK_NAME_AFTER_N...)."""
    src = _func_source(agent_main_source, "entrypoint")
    assert "TRANSLATE_NAME_AFTER_N_USER_TURNS" in src


def test_content_title_fires_once_per_session(agent_main_source):
    """The title trigger must fire AT MOST once per session (the backend
    force-overwrites — a second call would just burn tokens)."""
    src = _func_source(agent_main_source, "entrypoint")
    assert 'summary_state["fired"]' in src


def test_content_title_safety_net_on_session_close(agent_main_source):
    """Short sessions (the mid-session gate never reached) must still get a
    title: a disconnect/close safety net fires it when ≥1 source turn exists."""
    src = _func_source(agent_main_source, "entrypoint")
    assert "safety net" in src.lower()
    assert "dd.seq >= 1" in src


# ─── 7. Keyboard (lk.chat) text input → same translation pipeline ─────────
# iOS sends typed text over the lk.chat text-stream via
# `localParticipant.sendText(text, for: "lk.chat")`. Without wiring a
# RoomInputOptions text_input_cb the agent silently ignores typed text and
# only handles voice (STT). These locks ensure typed text is fed into the
# SAME pipeline the voice path uses, and is NOT republished to
# lk.transcription (iOS already renders the typed bubble locally — mirror of
# Tab 1 LearnPath's `test_lk_chat_handler_registered_via_room_input_options`).


def test_lk_chat_handler_registered_via_room_input_options(agent_main_source):
    """Keyboard input arrives on the lk.chat topic. session.start must pass
    room_input_options=RoomInputOptions(text_enabled=True, text_input_cb=...)
    so typed messages land in our handler instead of disappearing."""
    src = _func_source(agent_main_source, "entrypoint")
    assert "room_input_options=RoomInputOptions(" in src
    assert "text_enabled=True" in src
    assert "text_input_cb=_on_text_input" in src


def test_text_input_cb_feeds_same_translation_pipeline(agent_main_source):
    """The typed-text callback must run the SAME pipeline as voice: emit a
    `transcript` data message and enqueue onto stt_queue for translation."""
    src = _func_source(agent_main_source, "entrypoint")
    cb = src[src.index("async def _on_text_input"):src.index("await session.start(")]
    # reads ev.text defensively, skips empty
    assert 'getattr(ev, "text", "")' in cb
    # same transcript data-message the voice path publishes
    assert '"type": "transcript"' in cb
    assert '"seq": dd.seq' in cb
    # feeds the translation worker queue
    assert "stt_queue.put_nowait(" in cb
    # persists the source turn as a user turn (same as voice)
    assert '_persist(dd.seq, "user", cleaned)' in cb


def test_text_input_cb_does_not_republish_to_transcription(agent_main_source):
    """iOS renders the typed bubble locally before sending; the agent must NOT
    republish typed text to lk.transcription or it would duplicate the bubble.
    Only the `transcript` data message is allowed out."""
    src = _func_source(agent_main_source, "entrypoint")
    cb = src[src.index("async def _on_text_input"):src.index("await session.start(")]
    assert "lk.transcription" not in cb
