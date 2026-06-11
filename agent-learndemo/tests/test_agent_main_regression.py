"""Static-pattern regression for the Demo Learning agent entrypoint.

Mirrors agent-learnpath/tests/test_agent_main_regression.py but locks the
demo-SPECIFIC contract that, if it regresses, silently breaks the trial flow:

  - registered as `agent_name="demo-agent"` (backend dispatches THIS name);
  - the trial lesson is fetched by userId ONLY via `get_demo_context`
    (NO lessonId / goal in dispatch metadata);
  - pronunciation scores persist as DEMO rows (lesson_id=0, evaluation_type
    "DEMO", mode "UNSCRIPTED") — exactly what getDemoResult reads;
  - `end_demo` waits for TTS playout BEFORE emitting `lesson.completed`
    (same race agent-learnpath's end_lesson guards against);
  - the LiveKit/voice contract matches the proven LearnPath wiring
    (sync_transcription, close_on_disconnect=False, use_realtime=True,
    AUDIO_ONLY subscribe, generate_reply kickoff, long user_away_timeout);
  - there is NO finite-state-machine tool (advance/record/end_lesson) — the
    LLM tracks the 5 steps from chat history.

These are source-pattern (AST/substring) checks: they run WITHOUT the heavy
livekit/openai/silero stack (see conftest livekit stub) and fail fast when
someone copies the LearnPath agent over the demo without re-checking it.
"""

from __future__ import annotations

import ast


# ─── agent registration ─────────────────────────────────────────────────────

def test_agent_registered_as_demo_agent(agent_main_source):
    """Backend dispatches DEMO_PRO_AGENT_NAME='demo-agent'; the worker MUST
    register under that exact name or no demo job ever lands here."""
    assert 'agent_name="demo-agent"' in agent_main_source


def test_no_lessonpath_agent_name_leak(agent_main_source):
    assert 'agent_name="learn-agent"' not in agent_main_source
    assert 'agent_name="roleplay-agent"' not in agent_main_source


# ─── context resolution (by userId only, no lessonId/goal) ──────────────────

def test_fetches_demo_context_by_user_id(agent_main_source):
    """The trial lesson is resolved entirely from the user's Survey — the
    agent calls get_demo_context(user_id), NOT a lesson-id lookup."""
    assert "get_demo_context(user_id)" in agent_main_source
    assert "AgentContextClient(" in agent_main_source


def test_does_not_read_lesson_id_or_goal_from_metadata(agent_main_source):
    """Dispatch metadata has NO lessonId / goal for the demo — guard against a
    copy/paste that re-introduces a lesson lookup."""
    assert 'md.get("lessonId")' not in agent_main_source
    assert 'md.get("goal")' not in agent_main_source
    assert "get_learning_context" not in agent_main_source


def test_aborts_when_no_user_id(agent_main_source):
    assert "if not user_id:" in agent_main_source


def test_aborts_when_demo_has_no_phrase(agent_main_source):
    assert 'if not demo.get("phrase"):' in agent_main_source


# ─── DEMO persistence contract (what getDemoResult reads) ───────────────────

def test_persists_as_demo_unscripted_lesson_zero(agent_main_source):
    """getDemoResult reads evaluation_histories WHERE evaluation_type='DEMO';
    rows must be lesson_id=0 + mode UNSCRIPTED or aggregation finds nothing."""
    assert "insert_evaluation_history(" in agent_main_source
    assert 'evaluation_type="DEMO"' in agent_main_source
    assert 'mode="UNSCRIPTED"' in agent_main_source
    assert "lesson_id=0" in agent_main_source


def test_emits_evaluation_result_for_scores(agent_main_source):
    """Reuses the same iOS data-channel contract (evaluation_message)."""
    assert "emit_evaluation_result(" in agent_main_source
    assert "emit_evaluation_skipped(" in agent_main_source


# ─── end_demo tool: wait for playout BEFORE lesson.completed ────────────────

def _func_body(source: str, name: str) -> str:
    tree = ast.parse(source)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
            return ast.get_source_segment(source, node) or ""
    raise AssertionError(f"function {name!r} not found in source")


def test_end_demo_waits_for_playout_before_completed(agent_main_source):
    """Equivalent to LearnPath's end_lesson playout guard: the Result screen
    must not appear before the wrap-up TTS finishes."""
    body = _func_body(agent_main_source, "end_demo")
    assert "wait_for_playout()" in body
    wait_idx = body.index("wait_for_playout()")
    emit_idx = body.index("emit_lesson_completed(")
    assert emit_idx > wait_idx, "end_demo emits lesson.completed BEFORE waiting for playout"


def test_end_demo_is_idempotent(agent_main_source):
    body = _func_body(agent_main_source, "end_demo")
    assert "demo_end_triggered" in body


# ─── voice / LiveKit wiring (matches proven LearnPath setup) ────────────────

def test_sync_transcription_enabled(agent_main_source):
    assert "sync_transcription=True" in agent_main_source


def test_close_on_disconnect_false(agent_main_source):
    """iOS keeps the room alive across reconnects — must NOT auto-close."""
    assert "close_on_disconnect=False" in agent_main_source


def test_stt_mode_config_driven_batch_default(agent_main_source):
    """2026-06-11 (ported from Freetalk): bilingual global learners → STT is
    BATCH gpt-4o-transcribe gated by the LOCAL Silero VAD (rejects room noise
    at the device, no English prompt anchor / near_field). Mode is config-
    driven (cfg.stt_use_realtime), default BATCH; realtime stays available via
    ENV STT_USE_REALTIME as a fallback. Both branches must exist."""
    assert "_build_stt(cfg)" in agent_main_source
    assert "cfg.stt_use_realtime" in agent_main_source
    assert 'kwargs["use_realtime"] = False' in agent_main_source  # batch (default)
    assert 'kwargs["use_realtime"] = True' in agent_main_source  # realtime fallback
    # English prompt anchor + near_field removed (bilingual global).
    assert "prompt=stt_prompt" not in agent_main_source
    assert "noise_reduction_type=cfg" not in agent_main_source
    # MultilingualModel KEPT (FSM + Azure scoring turn-taking).
    assert 'session_kwargs["turn_detection"] = MultilingualModel()' in agent_main_source


def test_subscribes_audio_only(agent_main_source):
    assert "AutoSubscribe.AUDIO_ONLY" in agent_main_source


def test_kickoff_uses_generate_reply(agent_main_source):
    """Step-1 hook must auto-start (no mic tap) via generate_reply, not say()
    as the primary path."""
    assert "session.generate_reply(instructions=initial_instructions)" in agent_main_source


def test_user_away_timeout_is_long(agent_main_source):
    """Short away-timeouts closed sessions early (LearnPath bug 2026-05-31)."""
    tree = ast.parse(agent_main_source)
    found = None
    for node in ast.walk(tree):
        if isinstance(node, ast.keyword) and node.arg == "user_away_timeout":
            if isinstance(node.value, ast.Constant):
                found = float(node.value.value)
    assert found is not None, "user_away_timeout not set"
    assert found >= 600.0, f"user_away_timeout too short: {found}"


def test_uses_filtered_agent_not_bare_agent(agent_main_source):
    """The hallucination/tool-leak filtering subclass must be used."""
    assert "class _FilteredAgent(Agent)" in agent_main_source
    assert "_FilteredAgent(" in agent_main_source


# ─── NO finite-state-machine tools (LLM tracks steps via chat history) ──────

def test_no_fsm_tools_registered(agent_main_source):
    """The demo has NO advance/record/end_lesson FSM — only end_demo. Check
    for actual tool defs/calls/imports, not prose (a comment may reference the
    LearnPath end_lesson it deliberately mirrors)."""
    assert "advance_to_next_step" not in agent_main_source
    assert "record_attempt" not in agent_main_source
    # no end_lesson tool definition / call / import — only end_demo exists
    assert "def end_lesson" not in agent_main_source
    assert "end_lesson(" not in agent_main_source
    assert "tools=[end_lesson" not in agent_main_source
    assert "import lesson_engine" not in agent_main_source
    assert "from lesson_engine" not in agent_main_source


def test_only_end_demo_tool_in_tools_list(agent_main_source):
    assert "tools=[end_demo]" in agent_main_source


# ─── refresh user summary after scoring (so Home recomputes) ────────────────

def test_refreshes_user_summary_after_persist(agent_main_source):
    body = _func_body(agent_main_source, "_assess_and_broadcast")
    assert "refresh_user_summary(" in body
    persist_idx = body.index("insert_evaluation_history(")
    refresh_idx = body.index("refresh_user_summary(")
    assert refresh_idx > persist_idx, "refresh must run AFTER insert"


# ─── Live tutor-language switch (Bug 2026-06-05) ─────────────────────────────
# Mid-session "Ngôn ngữ của gia sư" change must take effect WITHOUT reconnect,
# mirroring agent-learnpath/freetalk. iOS sends no live LiveKit signal, so the
# demo agent polls getDemoContext and rebuilds the prompt via update_instructions.

def test_lang_poller_defined(agent_main_source):
    """A background poller must exist (not a write-once language at entrypoint)."""
    assert "_lang_poller" in agent_main_source
    assert "asyncio.create_task(_lang_poller())" in agent_main_source


def test_lang_poller_refetches_demo_context(agent_main_source):
    """Poller re-fetches the demo context to detect a new responseLanguage."""
    # get_demo_context is called at entrypoint AND inside the poller (>= 2x).
    assert agent_main_source.count("get_demo_context(") >= 2
    assert 'fresh_user.get("responseLanguage")' in agent_main_source


def test_lang_poller_applies_new_prompt_live(agent_main_source):
    """On change, rebuild via _build_instructions + apply with update_instructions."""
    assert "_build_instructions(" in agent_main_source
    assert "agent.update_instructions(_build_instructions(new_lang))" in agent_main_source
    assert "[LANG-SWITCH]" in agent_main_source


def test_lang_state_is_mutable_holder(agent_main_source):
    """Language lives in a mutable holder the poller can update (not write-once)."""
    assert 'lang_state: dict[str, str] = {"response_language": response_language}' in agent_main_source
    assert 'lang_state["response_language"] = new_lang' in agent_main_source


def test_lang_poller_interval_from_config(agent_main_source):
    """Interval comes from cfg.lang_poll_interval_s (ENV-overridable, 0 disables)."""
    assert "cfg.lang_poll_interval_s" in agent_main_source
    assert "if interval <= 0:" in agent_main_source


def test_lang_poller_cancelled_on_shutdown(agent_main_source):
    """Poller task is cancelled cleanly on shutdown (no leak / no crash)."""
    assert "ctx.add_shutdown_callback(_cancel_lang_poller)" in agent_main_source
    assert "except asyncio.CancelledError:" in agent_main_source
