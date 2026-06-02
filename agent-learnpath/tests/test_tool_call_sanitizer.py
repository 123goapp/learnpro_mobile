"""Regression lock for the 2026-06-02 tool-call-leak bug (LearnPath Tab 1).

What happened:
  gpt-4o sometimes verbalised a tool invocation into its assistant CONTENT
  instead of emitting a structured tool call, e.g. it appended

      functions.end_lesson(ai_summary="Bạn làm rất tốt phần học từ vựng...")

  to the message. AgentSession forks content to BOTH tts_node (spoken) and
  transcription_node (the iOS bubble, sync_transcription=True), so the
  learner saw — and could hear — the raw function call after the real
  summary. Reported as: "AI phản hồi cả prompt trong tin nhắn".

Fix (locked by these tests):
  `tool_call_sanitizer.strip_tool_call_leak` + `sanitize_text_stream` scrub
  the leaked syntax at both outbound text forks while preserving the real
  conversational text. Wired into `_FilteredAgent.tts_node` /
  `transcription_node`.

These are BEHAVIORAL tests on the pure module (no livekit needed).
"""

from __future__ import annotations

import asyncio

from tool_call_sanitizer import strip_tool_call_leak, sanitize_text_stream


# ── strip_tool_call_leak — full-text scrub ─────────────────────────────────


def test_strips_namespaced_end_lesson_call_keeping_summary():
    raw = (
        "Hôm nay bạn học rất tốt! Hẹn gặp lại nhé! 👋\n\n"
        'functions.end_lesson(ai_summary="Bạn làm rất tốt phần học từ vựng '
        "và câu hỏi với 'What'. Tiếp tục luyện tập phát âm nhé!\")"
    )
    out = strip_tool_call_leak(raw)
    assert "functions.end_lesson" not in out
    assert "ai_summary" not in out
    assert "end_lesson(" not in out
    # The genuine conversational text survives intact.
    assert "Hôm nay bạn học rất tốt! Hẹn gặp lại nhé! 👋" in out


def test_strips_bare_call_without_functions_prefix():
    raw = 'Great job!\nend_lesson(ai_summary="Nice work, keep practicing!")'
    out = strip_tool_call_leak(raw)
    assert "end_lesson" not in out
    assert out.strip() == "Great job!"


def test_strips_other_tool_calls():
    raw = 'Let me continue. advance_to_next_step() Now the next word is "cat".'
    out = strip_tool_call_leak(raw)
    assert "advance_to_next_step" not in out
    assert "Let me continue." in out
    assert 'Now the next word is "cat".' in out


def test_handles_nested_parens_and_quotes_inside_args():
    raw = (
        "Done!\n"
        'record_attempt(item="say (hello)", correct=true, '
        'note="they said \\"hi\\" first")'
    )
    out = strip_tool_call_leak(raw)
    assert "record_attempt" not in out
    assert out.strip() == "Done!"


def test_strips_dangling_namespace_ref_without_parens():
    raw = "All set. functions.end_lesson"
    out = strip_tool_call_leak(raw)
    assert "end_lesson" not in out
    assert out.strip() == "All set."


def test_leaves_clean_text_untouched():
    clean = "Bạn đã hoàn thành bài học! Phát âm rất tốt. Hẹn gặp lại! 👋"
    assert strip_tool_call_leak(clean) == clean


def test_does_not_clobber_prose_mentioning_a_word_like_record():
    # "record" appears as prose, NOT as a call (no `(`), so it must survive.
    clean = "Try to record yourself speaking and listen back."
    assert strip_tool_call_leak(clean) == clean


# ── sanitize_text_stream — streaming scrub (TTS / transcription nodes) ──────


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
    # The call syntax is split mid-token across several chunks — the streaming
    # filter must still recognise and drop it whole.
    chunks = [
        "Hẹn gặp lại nhé! 👋\n\n",
        "functions.end_",
        'lesson(ai_summary="Tốt lắm,',
        ' tiếp tục nhé!")',
    ]
    out = _run_stream(chunks)
    assert "end_lesson" not in out
    assert "ai_summary" not in out
    assert "Hẹn gặp lại nhé! 👋" in out


def test_stream_preserves_clean_incremental_text():
    chunks = ["Hello ", "there, ", "great ", "job today!"]
    assert _run_stream(chunks) == "Hello there, great job today!"


def test_stream_drops_trailing_incomplete_call_at_eos():
    # Stream ends mid-call (model cut off) — the partial must not leak.
    chunks = ["Bye! ", 'end_lesson(ai_summary="unter']
    out = _run_stream(chunks)
    assert "end_lesson" not in out
    assert "ai_summary" not in out
    assert out.strip() == "Bye!"
