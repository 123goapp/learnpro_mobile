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
