"""Regression lock for the 2026-06-02 tool-call-leak bug (RolePlay).

Mirrors the LearnPath fix. gpt-4o sometimes verbalises a tool invocation into
its assistant CONTENT instead of emitting a structured tool call, e.g.:

    functions.end_roleplay(scores_json="...", feedback="...")
    check_tasks()

AgentSession forks content to BOTH tts_node (spoken) and transcription_node
(the iOS bubble, sync_transcription=True), so the learner saw — and could hear
— the raw call. This is COMPLEMENTARY to the end_roleplay JSON safety net
(which recovers behaviour from the raw content); the sanitizer scrubs the
visible/spoken CALL-syntax text at both outbound forks.

Behavioral tests on the pure module (no livekit needed).
"""

from __future__ import annotations

import asyncio

from tool_call_sanitizer import strip_tool_call_leak, sanitize_text_stream


# ── strip_tool_call_leak — full-text scrub ─────────────────────────────────


def test_strips_namespaced_end_roleplay_call_keeping_closing():
    raw = (
        "Bạn đã hoàn thành tình huống rất tốt! Hẹn gặp lại nhé! 👋\n\n"
        'functions.end_roleplay(feedback="Phát âm tốt, tiếp tục luyện ngữ '
        'pháp nhé!", scores_json="{\\"grammar\\": 8}")'
    )
    out = strip_tool_call_leak(raw)
    assert "end_roleplay" not in out
    assert "scores_json" not in out
    assert "feedback=" not in out
    assert "Bạn đã hoàn thành tình huống rất tốt! Hẹn gặp lại nhé! 👋" in out


def test_strips_bare_check_tasks_call():
    raw = "Let me see how you're doing. check_tasks() Great, keep going!"
    out = strip_tool_call_leak(raw)
    assert "check_tasks" not in out
    assert "Let me see how you're doing." in out
    assert "Great, keep going!" in out


def test_handles_nested_parens_and_quotes_inside_args():
    raw = (
        "Done!\n"
        'end_roleplay(feedback="you said \\"left\\" (correct!)", '
        'scores_json="{}")'
    )
    out = strip_tool_call_leak(raw)
    assert "end_roleplay" not in out
    assert out.strip() == "Done!"


def test_strips_dangling_namespace_ref_without_parens():
    raw = "All set. functions.end_roleplay"
    out = strip_tool_call_leak(raw)
    assert "end_roleplay" not in out
    assert out.strip() == "All set."


def test_leaves_clean_text_untouched():
    clean = "Tuyệt vời! Bạn hỏi đường rất tự nhiên. Hẹn gặp lại! 👋"
    assert strip_tool_call_leak(clean) == clean


def test_does_not_clobber_prose_mentioning_check():
    clean = "Let me check the map and tell you the way."
    assert strip_tool_call_leak(clean) == clean


# ── sanitize_text_stream — streaming scrub ─────────────────────────────────


def _run_stream(chunks: list[str]) -> str:
    async def _src():
        for c in chunks:
            yield c

    async def _collect() -> str:
        out = []
        async for piece in sanitize_text_stream(_src()):
            out.append(piece)
        return "".join(out)

    return asyncio.run(_collect())


def test_stream_removes_leak_split_across_chunks():
    chunks = [
        "Hẹn gặp lại nhé! 👋\n\n",
        "functions.end_",
        'roleplay(feedback="Tốt lắm,',
        ' tiếp tục nhé!", scores_json="{}")',
    ]
    out = _run_stream(chunks)
    assert "end_roleplay" not in out
    assert "scores_json" not in out
    assert "Hẹn gặp lại nhé! 👋" in out


def test_stream_preserves_clean_incremental_text():
    chunks = ["Hello ", "there, ", "nice ", "conversation!"]
    assert _run_stream(chunks) == "Hello there, nice conversation!"


def test_stream_drops_trailing_incomplete_call_at_eos():
    chunks = ["Bye! ", 'end_roleplay(feedback="unter']
    out = _run_stream(chunks)
    assert "end_roleplay" not in out
    assert out.strip() == "Bye!"
