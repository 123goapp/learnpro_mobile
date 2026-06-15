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


# ── narrated / markdown directive leak (2026-06-03) ────────────────────────
# gpt-4o parrots the prompt wording "INVOKE `end_roleplay` with:" and dumps the
# args as a bullet list (NO parens), e.g. the iOS screenshot:
#     INVOKE `end_roleplay` with:
#     - `comm_score`: 90
#     - `grammar_score`: 95
#     - `vocab_score`: 95


def test_strips_invoke_directive_with_score_bullets():
    raw = (
        'Great use of "My name is" and "I\'m from"! It was nice meeting you, '
        "Huong. I hope we can chat again soon!\n\n"
        "INVOKE `end_roleplay` with:\n"
        "- `comm_score`: 90\n"
        "- `grammar_score`: 95\n"
        "- `vocab_score`: 95"
    )
    out = strip_tool_call_leak(raw)
    assert "end_roleplay" not in out
    assert "comm_score" not in out
    assert "grammar_score" not in out
    assert "INVOKE" not in out
    assert "-" not in out  # the bullet list is gone
    assert out.rstrip().endswith("chat again soon!")


def test_strips_lowercase_call_directive():
    raw = "Tạm biệt nhé!\ncall end_roleplay with comm_score 80"
    out = strip_tool_call_leak(raw)
    assert "end_roleplay" not in out
    assert out.strip() == "Tạm biệt nhé!"


def test_directive_leak_in_middle_keeps_following_prose():
    raw = (
        "Bye!\n"
        "INVOKE `check_tasks` with:\n"
        "- order: 3\n"
        "\n"
        "Keep practising!"
    )
    out = strip_tool_call_leak(raw)
    assert "check_tasks" not in out
    assert "INVOKE" not in out
    assert "Bye!" in out
    assert "Keep practising!" in out


def test_does_not_clobber_prose_starting_with_use():
    clean = "Use the phrase 'I have' next time. See you!"
    assert strip_tool_call_leak(clean) == clean


def test_stream_removes_invoke_directive_split_across_chunks():
    chunks = [
        "I hope we can chat again soon!\n\n",
        "INVOKE `end_",
        "roleplay` with:\n- `comm_score`: 90",
        "\n- `grammar_score`: 95\n- `vocab_score`: 95",
    ]
    out = _run_stream(chunks)
    assert "end_roleplay" not in out
    assert "INVOKE" not in out
    assert "comm_score" not in out
    assert out.rstrip().endswith("chat again soon!")


def test_stream_drops_directive_header_only_at_eos():
    chunks = ["Goodbye! ", "INVOKE `end_roleplay` with the scores"]
    out = _run_stream(chunks)
    assert "end_roleplay" not in out
    assert "INVOKE" not in out
    assert out.strip() == "Goodbye!"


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


# ── 2026-06-14: bare end_roleplay JSON PAYLOAD leaked as content ─────────────
# Biến thể KHÁC call-syntax/directive: LLM nhả thẳng object JSON tham số
# end_roleplay (`{ "highlights":..., "errors_json":..., "comm_score":90 }`) vào
# bubble — không có `end_roleplay(` lẫn `INVOKE`. Nhận diện bằng signature key.
_PAYLOAD = (
    '{\n  "highlights": ["Asked about my family", "Friendly chat"],\n'
    '  "errors_json": "[{\\"original\\":\\"What your name\\",'
    '\\"correction\\":\\"What is your name\\"}]",\n'
    '  "suggestions": ["Ask about your family members"],\n'
    '  "comm_score": 90, "grammar_score": 80, "vocab_score": 85\n}'
)


def test_strip_removes_bare_end_roleplay_json_keeps_prose():
    out = strip_tool_call_leak("Thanks for chatting! Goodbye.\n" + _PAYLOAD)
    assert "errors_json" not in out
    assert "comm_score" not in out
    assert "highlights" not in out
    assert "Goodbye." in out


def test_strip_removes_fenced_end_roleplay_json():
    out = strip_tool_call_leak('Great job!\n```json\n{"comm_score": 70, "errors_json": "[]"}\n```')
    assert "comm_score" not in out and "errors_json" not in out
    assert "Great job!" in out


def test_strip_does_not_touch_legit_dialogue_with_brace():
    legit = "Let's meet at 3 o'clock — my family {is} great!"
    assert strip_tool_call_leak(legit) == legit


def test_stream_holds_and_drops_payload_split_across_chunks():
    chunks = [
        "Thanks! Bye.\n{",
        '\n  "highlights": ["x"],',
        '\n  "comm_score": 90,',
        ' "errors_json": "[]" }',
    ]
    out = _run_stream(chunks)
    assert "comm_score" not in out
    assert "errors_json" not in out
    assert "highlights" not in out
    assert "Bye." in out
