"""Source-pattern regression tests for agent_main.py.

Same approach as agent-learnpath/tests/test_agent_main_regression.py:
scan the source for the patterns that fix each known bug. If any future
refactor drops one of these patterns, a test fails.

Specifically guards:
  - Bug 1 (end timing): end_roleplay tool waits for TTS playout before
    emitting lesson.completed.
  - Bug 3 (voice/text): sync_transcription enabled, close_on_disconnect
    False, no manual republish on keyboard, STT pinned.
  - Bug 4 (AI auto-speak): no audio_track wait block, generate_reply
    for kickoff, user_away_timeout >= 600, AUDIO_ONLY subscribe.
  - 3-profile dispatch preserved.
  - Timer watcher present.
"""

from __future__ import annotations

import ast
import os
import re


_SOURCE: str = ""


def _func_source(tree: ast.Module, name: str) -> str:
    for node in ast.walk(tree):
        if isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef)) and node.name == name:
            seg = ast.get_source_segment(_SOURCE, node)
            if seg:
                return seg
    raise AssertionError(f"function {name!r} not found in agent_main.py")


def _load(src: str) -> ast.Module:
    global _SOURCE
    _SOURCE = src
    return ast.parse(src)


# ── Bug 1 — end_roleplay waits for TTS playout ─────────────────────────────


def test_end_roleplay_waits_for_playout(agent_main_source):
    tree = _load(agent_main_source)
    src = _func_source(tree, "end_roleplay")
    assert "wait_for_playout" in src
    wait_idx = src.find("wait_for_playout")
    emit_idx = src.find("emit_lesson_completed")
    assert 0 <= wait_idx < emit_idx, (
        "end_roleplay must `await wait_for_playout()` BEFORE "
        "`emit_lesson_completed()` — same Bug 1 class as Tab 1"
    )


def test_end_roleplay_has_dedupe_guard(agent_main_source):
    tree = _load(agent_main_source)
    src = _func_source(tree, "end_roleplay")
    assert "roleplay_end_triggered" in src, (
        "end_roleplay must set/check a guard flag so the LLM + timer "
        "watcher don't both fire it"
    )


# ── Persist end-of-session feedback (Result screen, no extra LLM) ──────────


def test_end_roleplay_persists_feedback_before_emit(agent_main_source):
    """end_roleplay must persist the summary (highlights/errors/suggestions)
    to the DB BEFORE emitting lesson.completed, so the backend Result endpoint
    can serve the feedback durably WITHOUT a second LLM call. Locks the
    persist call + ordering (persist → emit)."""
    tree = _load(agent_main_source)
    src = _func_source(tree, "end_roleplay")
    assert "update_roleplay_feedback" in src, (
        "end_roleplay must call update_roleplay_feedback(...) to persist the "
        "summary so getRoleplayResult can drop the redundant OpenAI call"
    )
    persist_idx = src.find("update_roleplay_feedback")
    emit_idx = src.find("emit_lesson_completed")
    assert 0 <= persist_idx < emit_idx, (
        "must persist feedback BEFORE emitting lesson.completed"
    )
    # It persists the very same `summary` dict that the event carries.
    assert "feedback=summary" in src.replace(" ", "")


def test_update_roleplay_feedback_imported(agent_main_source):
    assert "update_roleplay_feedback" in agent_main_source.split("def end_roleplay")[0], (
        "update_roleplay_feedback must be imported from progress_persist"
    )


# ── Completion-summary timing (bug 2026-06-02) ─────────────────────────────


def test_end_roleplay_defers_task_completion_to_spoken_wrapup(agent_main_source):
    """When all tasks complete, the learner must HEAR a spoken completion
    summary before the Result screen appears. The model almost always calls
    end_roleplay WITHOUT speaking a closing → wait_for_playout drained nothing
    → lesson.completed emitted instantly → Result popped silent (bug
    2026-06-02). Lock that end_roleplay DEFERS the task-completion case to a
    background wrap-up instead of emitting straight away: the defer branch is
    gated on `all_tasks_completed` + `closing_spoken`, schedules
    `_emit_completion_summary`, and RETURNS before the emit path."""
    tree = _load(agent_main_source)
    src = _func_source(tree, "end_roleplay")
    assert "all_tasks_completed" in src
    assert "closing_spoken" in src
    assert "_emit_completion_summary" in src
    assert "asyncio.create_task" in src
    # The defer branch must return BEFORE the wait_for_playout / emit path so
    # the premature (speechless) call does NOT emit lesson.completed itself.
    defer_idx = src.find("_emit_completion_summary")
    emit_idx = src.find("emit_lesson_completed")
    assert 0 <= defer_idx < emit_idx, (
        "the task-completion defer (create_task + return) must come BEFORE the "
        "emit path, so end_roleplay hands off instead of emitting silent"
    )
    assert "wrapup_pending" in src


def test_emit_completion_summary_speaks_then_emits(agent_main_source):
    """The background wrap-up mirrors the proven `_time_watcher` pattern: FORCE
    a spoken summary via generate_reply, AWAIT its playout, THEN emit. Lock the
    ordering generate_reply → wait_for_playout → emit_lesson_completed, plus the
    idempotency guard, so a future refactor can't drop the speak-before-emit."""
    tree = _load(agent_main_source)
    src = _func_source(tree, "_emit_completion_summary")
    # Strip the docstring/comments so prose mentioning these tokens doesn't
    # skew the ordering check (only the executable code should count).
    src = re.sub(r'"""[\s\S]*?"""', "", src)
    src = re.sub(r"(?m)#.*$", "", src)
    gen_idx = src.find("generate_reply")
    wait_idx = src.find("wait_for_playout")
    emit_idx = src.find("emit_lesson_completed")
    assert 0 <= gen_idx < wait_idx < emit_idx, (
        "_emit_completion_summary must generate_reply (speak) → wait_for_playout "
        "→ THEN emit_lesson_completed"
    )
    assert "roleplay_end_triggered" in src
    assert "update_roleplay_feedback" in src


def test_time_watcher_marks_closing_spoken(agent_main_source):
    """The time-based ending forces a spoken goodbye via generate_reply, so it
    must set `closing_spoken = True` → the subsequent end_roleplay takes the
    normal wait-then-emit path, NOT the forced task-completion wrap-up (which
    would speak a second, redundant summary)."""
    tree = _load(agent_main_source)
    src = _func_source(tree, "entrypoint")
    assert "sess_state.closing_spoken = True" in src


def test_session_is_exposed_to_tools(agent_main_source):
    """end_roleplay / the wrap-up reach the live session via ctx.userdata.
    Lock that entrypoint wires `sess_state.session = session` AND that
    SessionState initializes the attribute — otherwise the forced wrap-up
    silently no-ops (getattr -> None) and we regress to the silent emit."""
    assert "sess_state.session = session" in agent_main_source
    assert "self.session" in agent_main_source


# ── Bug 3 — voice + text logic ─────────────────────────────────────────────


def test_sync_transcription_enabled(agent_main_source):
    assert "sync_transcription=True" in agent_main_source


def test_close_on_disconnect_false(agent_main_source):
    assert "close_on_disconnect=False" in agent_main_source


def test_stt_uses_gpt4o_transcribe_with_detect_language(agent_main_source):
    assert "gpt-4o-transcribe" in agent_main_source
    assert "detect_language=True" in agent_main_source
    # NOTE (2026-06-01, Option 2): a Whisper `prompt=` is sent again, but as a
    # NON-CONVERSATIONAL English VOCABULARY LIST that anchors language toward
    # English (global learners' target language) so short utterances stop
    # transliterating to random scripts. The OLD instructional prompt must
    # stay out (it echoed as a phantom turn), but the new vocab-list prompt is
    # paired with is_prompt_echo so its echo is dropped without false-dropping.
    assert "stt_prompt" in agent_main_source
    assert "prompt=stt_prompt" in agent_main_source
    assert "is_prompt_echo" in agent_main_source
    assert "Keep the original language; do NOT translate" not in agent_main_source


def test_scenario_words_defined_before_use(agent_main_source):
    """Regression (2026-06-01): removing the STT prompt accidentally deleted
    the `scenario_words` block too, but `record_user_turn(extra_english_words=
    scenario_words)` still uses it → NameError on every user turn. Lock that
    scenario_words is defined and the assignment precedes the usage."""
    assert "scenario_words: set[str] = set()" in agent_main_source
    assert "extra_english_words=scenario_words" in agent_main_source
    def_idx = agent_main_source.index("scenario_words: set[str] = set()")
    use_idx = agent_main_source.index("extra_english_words=scenario_words")
    assert def_idx < use_idx, "scenario_words must be defined before it is used"


def test_stt_pins_use_realtime_true(agent_main_source):
    """livekit-plugins-openai 1.5.x defaults `use_realtime=False`, which yields
    STTCapabilities(streaming=False, interim_results=False) for `gpt-4o-transcribe`.
    Under our agent-level Silero VAD pipeline, that path silently drops audio →
    NO `user_input_transcribed` events fire → user speaks but nothing happens.
    Must pin `use_realtime=True` so the plugin opens the OpenAI Realtime WSS
    endpoint with server-side VAD. Catches a future "tidy up" that removes
    this kwarg."""
    assert "use_realtime=True" in agent_main_source


def test_keyboard_handler_does_not_republish_transcription(agent_main_source):
    tree = _load(agent_main_source)
    src = _func_source(tree, "entrypoint")
    kb_idx = src.find("_on_text_input")
    assert kb_idx > 0
    window = src[kb_idx : kb_idx + 2500]
    # iOS already renders the typed bubble locally. Any republish via
    # lk.transcription creates duplicates.
    assert "_publish_transcription" not in window
    assert "stream_text(" not in window


# ── Bug 4 — AI auto-speak ──────────────────────────────────────────────────


def test_no_audio_track_wait_blocks_entrypoint(agent_main_source):
    forbidden = [
        "asyncio.wait_for(audio_track_ready.wait()",
        "audio_track_ready.wait()",
    ]
    for pat in forbidden:
        assert pat not in agent_main_source, (
            f"Banned wait pattern {pat!r} — blocks AI from speaking until "
            f"iOS publishes mic (Tab1-equivalent bug)"
        )


def test_kickoff_uses_generate_reply(agent_main_source):
    assert "session.generate_reply(instructions=kickoff_instructions)" in agent_main_source


def test_fresh_kickoff_learning_opens_in_character(agent_main_source):
    """Bug 2026-06-22: LearnPath Tab3 (profile LEARNING, openingLine rỗng ở 198/233) → kickoff cũ ép nói
    "Hello!" → MỌI roleplay chào giống nhau + không vào vai. Fix: profile LEARNING mở màn TRONG VAI theo
    roleAI + scenario. CHỈ áp LEARNING — bottom-bar (ROLEPLAY) + CUSTOM giữ nhánh ép-câu cũ (bug CHỈ ở
    LearnPath Tab3, KHÔNG đụng bottom-bar)."""
    src = agent_main_source
    assert "Start the roleplay NOW as" in src
    assert "OPEN THE SCENE in character" in src
    # gate theo profile LEARNING (chỉ LearnPath Tab3)
    assert "elif sess_state.profile == RoleplayProfileType.LEARNING:" in src
    # nhánh else (bottom-bar ROLEPLAY + CUSTOM) VẪN giữ ép-câu cũ → KHÔNG đụng bottom-bar
    assert "Speak this opening line in character" in src


def test_user_away_timeout_long(agent_main_source):
    m = re.search(r"user_away_timeout\s*=\s*([0-9.]+)", agent_main_source)
    assert m, "user_away_timeout missing — defaults to 15s, too short"
    assert float(m.group(1)) >= 600


def test_audio_only_subscribe(agent_main_source):
    assert "AutoSubscribe.AUDIO_ONLY" in agent_main_source


def test_min_interruption_words_protects_against_short_noises(agent_main_source):
    m = re.search(r"min_interruption_words\s*=\s*(\d+)", agent_main_source)
    assert m
    assert int(m.group(1)) >= 3


# ── 3-profile dispatch must remain ─────────────────────────────────────────


def test_three_profiles_dispatched(agent_main_source):
    """LearnPath Tab 3 + RolePlay Tab + Custom RolePlay all route through
    this agent. The 3-profile switch must remain or one of the iOS
    surfaces silently loses scenario context."""
    assert "RoleplayProfileType.LEARNING" in agent_main_source
    assert "RoleplayProfileType.CUSTOM" in agent_main_source
    assert "RoleplayProfileType.ROLEPLAY" in agent_main_source
    assert "lesson_roleplay.build_prompt" in agent_main_source
    assert "custom_roleplay.build_prompt" in agent_main_source
    assert "scenario_roleplay.build_prompt" in agent_main_source


# ── Timer watcher must remain ──────────────────────────────────────────────


def test_time_watcher_is_started(agent_main_source):
    """If no time watcher, sessions stay open forever even when the
    duration ran out. Catches the case where someone deletes the
    coroutine while "tidying up"."""
    assert "_time_watcher" in agent_main_source
    assert "time_remaining_seconds" in agent_main_source
    assert "TIME IS UP" in agent_main_source


# ── Tools are registered ───────────────────────────────────────────────────


def test_check_tasks_and_end_roleplay_tools_registered(agent_main_source):
    # Both tools must be passed to `tools=[...]` on Agent construction.
    m = re.search(r"tools=\[([^\]]+)\]", agent_main_source)
    assert m, "Agent must register tools=[...]"
    tools_list = m.group(1)
    assert "check_tasks" in tools_list
    assert "end_roleplay" in tools_list


def test_no_extra_reply_after_completion_wrapup(agent_main_source):
    """2026-06-14: sau khi roleplay KẾT THÚC (đủ task + đang/đã tổng kết),
    on_user_turn_completed raise StopResponse → LLM KHÔNG sinh reply ngắn ("It…")
    thừa cho lượt user lọt vào lúc nói summary (rồi bị FE cắt khi chuyển Kết quả)."""
    src = agent_main_source
    assert "StopResponse" in src, "phải import StopResponse"
    i = src.index("async def on_user_turn_completed(")
    body = src[i : i + 1000]
    assert "completion_wrapup_started" in body
    assert "roleplay_end_triggered" in body
    assert "raise StopResponse()" in body
    # backup: cắt generation đang dở sau khi emit lesson.completed
    j = src.index("async def _emit_completion_summary(")
    wrap = src[j : j + 3800]
    assert ".interrupt()" in wrap


def test_llm_model_is_gpt_4_1(agent_main_source):
    """2026-06-18 (model policy): RolePlay LLM gpt-4o-mini → gpt-4.1. Lý do:
    gpt-4o-mini gọi function-tool (check_tasks/end_roleplay) không đáng tin →
    không check/Done được task (cùng họ lỗi LearnPath 2026-06-18). gpt-4.1 gọi
    tool tin cậy + là chat model thường → rơi vào nhánh `temperature` (KHÔNG vào
    nhánh gpt-5 reasoning_effort). config default + env đều gpt-4.1."""
    cfg = open(
        os.path.join(os.path.dirname(__file__), "..", "config.py"), encoding="utf-8"
    ).read()
    assert 'openai_model: str = "gpt-4.1"' in cfg
    assert 'os.environ.get("OPENAI_MODEL", "gpt-4.1")' in cfg
    # không dòng CODE nào (bỏ comment) còn default gpt-5*/gpt-4o-mini LLM
    code_lines = [ln for ln in cfg.splitlines() if not ln.lstrip().startswith("#")]
    assert all(
        "openai_model" not in ln or ("gpt-5" not in ln and "gpt-4o-mini" not in ln)
        for ln in code_lines
    )
    # gpt-4.1 KHÔNG startswith gpt-5 → đi nhánh temperature
    assert not "gpt-4.1".startswith("gpt-5")
    assert 'cfg.openai_model.startswith("gpt-5")' in agent_main_source
    assert '"temperature": 0.7' in agent_main_source
    # nhánh gpt-5 reasoning_effort vẫn còn trong code (chỉ kích hoạt khi ENV gpt-5*)
    assert '"reasoning_effort": "minimal"' in agent_main_source


def test_tts_prewarmed_before_kickoff(agent_main_source):
    """2026-06-16: TTS cold-start (TTFB ~2.9s vs ~0.8s warm) làm câu mở đầu giật/lag.
    Làm ấm connection TTS bằng synth throwaway TRƯỚC kickoff (fire-and-forget)."""
    assert "async def _prewarm_tts(" in agent_main_source
    assert "asyncio.create_task(_prewarm_tts(" in agent_main_source
    assert "_tts = openai.TTS(" in agent_main_source
    assert "tts=_tts," in agent_main_source
