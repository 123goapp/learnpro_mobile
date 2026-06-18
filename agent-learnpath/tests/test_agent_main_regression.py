"""Bug-1 + Bug-3 + Bug-4 regression — static-pattern tests on agent_main.py.

These bugs were all "the agent was assembled the wrong way" — not data
problems. So the cheapest regression check is: scan the source code for
the patterns that fix each bug, and fail loud if any pattern is dropped
during a future refactor.

Each test maps to a specific past bug:

  Bug 1 — end_lesson fires before TTS finishes
          (iOS: "AI chưa nói tổng kết đã hiện màn tổng kết")
  Bug 3 — voice/text desync, duplicate keyboard bubbles, ordering
  Bug 4 — AI doesn't speak until user taps mic
"""

from __future__ import annotations

import ast
import re


def _func_source(tree: ast.Module, name: str) -> str:
    """Return the source segment for the top-level / class-level function
    named `name`. Returns the SECOND match if `name == "end_lesson"` (the
    @function_tool decorated one) — there's no second match in practice
    but we keep the lookup defensive."""
    for node in ast.walk(tree):
        if isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef)) and node.name == name:
            return ast.get_source_segment(_SOURCE, node) or ""
    raise AssertionError(f"function {name!r} not found in agent_main.py")


# `_SOURCE` is populated by the fixture below — top-level so _func_source
# can reach it. Set in `_load_source`.
_SOURCE: str = ""


def _load_source(agent_main_source: str) -> ast.Module:
    global _SOURCE
    _SOURCE = agent_main_source
    return ast.parse(agent_main_source)


# ── Bug 1 — end_lesson waits for TTS playout before emitting ───────────────


def test_end_lesson_tool_waits_for_playout(agent_main_source):
    """`end_lesson` tool MUST await ctx.wait_for_playout() BEFORE
    emit_lesson_completed. Otherwise iOS Result screen pops in mid-summary."""
    tree = _load_source(agent_main_source)
    src = _func_source(tree, "end_lesson")
    assert "wait_for_playout" in src, (
        "end_lesson must call wait_for_playout to wait for TTS to finish"
    )
    # Order matters: wait BEFORE emit.
    wait_idx = src.find("wait_for_playout")
    emit_idx = src.find("emit_lesson_completed")
    assert 0 <= wait_idx < emit_idx, (
        "end_lesson must `await wait_for_playout()` BEFORE "
        "`emit_lesson_completed()` — current order would emit before "
        "TTS finishes playing"
    )


def test_auto_end_fallback_waits_for_playout(agent_main_source):
    """The conversation_item_added handler's auto-end path must ALSO wait
    for the SpeechHandle to playout before firing lesson.completed."""
    tree = _load_source(agent_main_source)
    src = _func_source(tree, "entrypoint")
    # The fallback uses `session.current_speech.wait_for_playout()`.
    auto_end_idx = src.find("[auto-end]")
    assert auto_end_idx > 0, "auto-end fallback block missing"
    # Look for wait_for_playout within ~1500 chars of the auto-end marker.
    window = src[auto_end_idx : auto_end_idx + 2000]
    assert "wait_for_playout" in window, (
        "auto-end fallback must wait for TTS playout before emitting "
        "lesson.completed (otherwise Result screen pops in mid-summary)"
    )
    # And the emit MUST be inside the same async function, AFTER the wait.
    wait_offset = window.find("wait_for_playout")
    emit_offset = window.find("emit_lesson_completed")
    assert 0 <= wait_offset < emit_offset


# ── Bug 3 — voice/text logic stays correct ─────────────────────────────────


def test_sync_transcription_enabled(agent_main_source):
    """RoomOutputOptions(sync_transcription=True) is what locks AI text
    streaming to TTS playback. Lose this → text races ahead of voice
    → "AI/User message order lệch" bug."""
    assert "sync_transcription=True" in agent_main_source


def test_close_on_disconnect_false(agent_main_source):
    """iOS muting/unmuting the mic toggles a participant-disconnect signal.
    If close_on_disconnect=True (default), the session closes mid-greeting
    → RuntimeError: AgentSession is closing."""
    assert "close_on_disconnect=False" in agent_main_source


def test_keyboard_handler_does_not_republish_to_transcription(agent_main_source):
    """iOS LessonDetailViewModel.sendUserText() already appends the typed
    bubble locally BEFORE calling LiveKit.sendMessage(). If the agent
    republishes via lk.transcription, iOS gets two identical bubbles."""
    tree = _load_source(agent_main_source)
    src = _func_source(tree, "entrypoint")
    # Locate the _on_text_input inner function block (the keyboard
    # handler registered as RoomInputOptions.text_input_cb).
    kb_idx = src.find("_on_text_input")
    assert kb_idx > 0, "Keyboard handler _on_text_input missing"
    # Read until end of function. Inner function bodies are short (~30
    # lines); grabbing 2500 chars is enough to cover it.
    window = src[kb_idx : kb_idx + 2500]
    # MUST NOT call _publish_transcription inside the keyboard handler.
    # (We don't even define _publish_transcription anymore; this guards
    # against re-introducing a custom republish helper.)
    assert "_publish_transcription" not in window, (
        "_on_text_input must NOT republish via _publish_transcription "
        "— iOS already shows the typed bubble locally, causing duplicates"
    )
    # Defense-in-depth: also forbid any direct stream_text call here
    # that would create a duplicate transcription bubble.
    assert "stream_text(" not in window, (
        "_on_text_input must NOT call room.local_participant.stream_text "
        "— same duplicate-bubble bug class"
    )


def test_stt_language_pinned_for_consistency(agent_main_source):
    """STT must use gpt-4o-transcribe (full, not mini) + detect_language.

    Đường A (2026-06-11): bilingual GLOBAL learners → the English vocab-list
    prompt anchor + is_prompt_echo were REMOVED (they mis-detected short
    native-language speech, transliterating it to random scripts). STT mode is
    config-driven, default BATCH gpt-4o-transcribe gated by the local Silero
    VAD."""
    assert "gpt-4o-transcribe" in agent_main_source
    assert "detect_language=True" in agent_main_source
    assert "cfg.stt_use_realtime" in agent_main_source
    # English-anchor prompt + is_prompt_echo wiring must be GONE.
    assert "prompt=stt_prompt" not in agent_main_source
    assert "is_prompt_echo(" not in agent_main_source
    assert "Keep the original language; do NOT translate" not in agent_main_source


def test_stt_mode_config_driven_batch_default(agent_main_source):
    """2026-06-11 (verified live on Demo/Freetalk): BATCH gpt-4o-transcribe
    works on 1.5.x and rejects room noise far better than realtime (local
    Silero VAD gates audio before OpenAI). Default BATCH; realtime stays
    available via ENV STT_USE_REALTIME as a fallback."""
    assert 'kwargs["use_realtime"] = False' in agent_main_source  # batch (default)
    assert 'kwargs["use_realtime"] = True' in agent_main_source  # realtime fallback


# ── Bug 4 — AI must auto-speak on lesson entry ─────────────────────────────


def test_no_audio_track_wait_blocking_entrypoint(agent_main_source):
    """We previously blocked the entrypoint waiting for iOS to publish the
    mic track — that wait ran 15-30s, during which AI couldn't speak.
    Demo doesn't wait; we shouldn't either."""
    # Two old wait patterns we MUST NOT regress to:
    forbidden = [
        "asyncio.wait_for(audio_track_ready.wait()",
        "audio_track_ready.wait()",
    ]
    for pat in forbidden:
        assert pat not in agent_main_source, (
            f"Found banned wait pattern in agent_main.py: {pat!r}. "
            "This wait blocks AI from speaking until iOS publishes mic — "
            "exactly the 'AI doesn't speak until I tap mic' bug."
        )


def test_kickoff_uses_generate_reply(agent_main_source):
    """Match demo: greeting fires via session.generate_reply(instructions=...).
    session.say() leaves the audio output sink lazy-initialized on iOS,
    so the AI is silent until the first user_input event arrives."""
    assert "session.generate_reply(instructions=initial_instructions)" in agent_main_source
    # And initial_instructions must reference the lesson name + tutor name
    # so the LLM produces a tailored greeting (not a generic line).
    assert "lesson_name" in agent_main_source
    assert "LINA" in agent_main_source


def test_kickoff_logs_resuming_flag(agent_main_source):
    """Diagnostic regression — the kickoff log MUST include the resuming
    flag so future "AI didn't say welcome back" reports can be debugged
    from `docker logs` without re-instrumenting the agent."""
    assert "resuming=%s" in agent_main_source, (
        "kickoff log lost the `resuming=` field; without it we cannot tell "
        "if the agent's resume detection (agentState non-null) is firing"
    )


def test_resume_kickoff_mandates_welcome_back_phrase(agent_main_source):
    """Bug regression (updated 2026-06-03, responseLanguage feature): the resume
    kickoff branch MUST instruct the LLM to emit a welcome-back as the FIRST
    sentence. The kickoff prompt is written in ENGLISH (global learners) and the
    welcome-back follows the tutor's teaching language (`response_language`,
    from profile.responseLanguage, default native_language)."""
    # The resume branch must mandate a welcome-back as the FIRST sentence,
    # spoken in the tutor's response language.
    assert "welcome back" in agent_main_source.lower()
    assert "FIRST sentence MUST" in agent_main_source
    assert "spoken in {response_language}" in agent_main_source
    assert "RESUMING" in agent_main_source
    # And the instructions must also FORBID the LLM from re-greeting or
    # re-introducing the lesson topic.
    assert "greet from scratch" in agent_main_source
    assert "DO NOT re-introduce the lesson" in agent_main_source


def test_user_away_timeout_is_long(agent_main_source):
    """Default 15s is too short — iOS keeps mic muted at start, no audio
    flows, AgentSession closes "user away" → AI greeting dropped.
    Pin to >= 600 (10 min)."""
    m = re.search(r"user_away_timeout\s*=\s*([0-9.]+)", agent_main_source)
    assert m, "user_away_timeout not configured — defaults to 15s, too short"
    val = float(m.group(1))
    assert val >= 600, (
        f"user_away_timeout={val}s is too short. iOS may not send audio "
        f"for several minutes; pin to >= 600s to keep session alive."
    )


def test_audio_only_subscribe_mode(agent_main_source):
    """Match demo: AutoSubscribe.AUDIO_ONLY. SUBSCRIBE_ALL was eating
    audio events in earlier livekit-agents 1.x versions."""
    assert "AutoSubscribe.AUDIO_ONLY" in agent_main_source


def test_lk_chat_handler_registered_via_room_input_options(agent_main_source):
    """Keyboard input arrives on the lk.chat topic. RoomInputOptions
    must register `text_input_cb` so it lands in our handler — otherwise
    typed messages silently disappear."""
    assert "text_input_cb=_on_text_input" in agent_main_source
    assert "text_enabled=True" in agent_main_source


# ── Bug 3 again — interruption tuning prevents AI getting cut by "uhm" ─────


def test_min_interruption_words_protects_against_short_noises(agent_main_source):
    """min_interruption_words >= 3 prevents a single 'uhm'/cough from
    cancelling the AI's in-flight speech."""
    m = re.search(r"min_interruption_words\s*=\s*(\d+)", agent_main_source)
    assert m, "min_interruption_words missing"
    assert int(m.group(1)) >= 3
    m = re.search(r"min_interruption_duration\s*=\s*([0-9.]+)", agent_main_source)
    assert m
    assert float(m.group(1)) >= 1.0


# ── Model policy — LearnPath LLM phải đủ mạnh cho FSM tool-driven ──────────────


def test_llm_model_is_gpt_4o(agent_main_source):
    """2026-06-18: LearnPath Tab 1 advance step + end bài 100% dựa LLM gọi tool
    im lặng (advance_to_next_step / end_lesson), KHÔNG có backstop deterministic.
    CẢ gpt-4o-mini LẪN gpt-4.1 đều bị kẹt FSM (không gọi advance → tiến trình
    đứng + không chấm Azure) → dùng gpt-4o (đã verify chạy đúng). KHÓA model để
    không vô tình hạ về gpt-4o-mini/gpt-4.1/gpt-5."""
    import os

    cfg = open(
        os.path.join(os.path.dirname(__file__), "..", "config.py"), encoding="utf-8"
    ).read()
    assert 'openai_model: str = "gpt-4o"' in cfg
    assert 'os.environ.get("OPENAI_MODEL", "gpt-4o")' in cfg
    # không dòng CODE nào (bỏ comment) hạ về model kẹt-FSM (gpt-4o-mini/gpt-4.1)/gpt-5.
    code_lines = [ln for ln in cfg.splitlines() if not ln.lstrip().startswith("#")]
    for ln in code_lines:
        if "openai_model" in ln:
            assert "gpt-4o-mini" not in ln
            assert "gpt-4.1" not in ln
            assert "gpt-5" not in ln
    # gpt-4o là chat model thường → agent_main truyền temperature (KHÔNG gpt-5 path)
    assert "temperature=0.7" in agent_main_source
