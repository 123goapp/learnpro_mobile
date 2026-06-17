"""The internal telemetry-note scrub (Bug 2026-06-17 #3).

gpt-5-mini sometimes ECHOES the injected `[PRONUNCIATION TELEMETRY …]` data note
into its reply → the learner sees prompt/system text in the bubble. The sanitizer
must strip any leaked note line from BOTH the sync full-text scrub and the
streaming path (tts_node / transcription_node), while leaving real speech intact.
"""
from __future__ import annotations

import asyncio

from tool_call_sanitizer import sanitize_text_stream, strip_tool_call_leak

_NOTE = (
    "[PRONUNCIATION TELEMETRY — INTERNAL DATA, never say or quote this] "
    'overall_pron=88; recognised="hi"; target="Hello"; words_match=no; result=WRONG_WORDS_RETRY '
    "(act on result per the RESULT CODES in your instructions)."
)


def test_strip_removes_leaked_note_keeps_real_text():
    leaked = "Nice try! " + _NOTE
    out = strip_tool_call_leak(leaked)
    assert "PRONUNCIATION TELEMETRY" not in out
    assert "result=" not in out
    assert "Nice try!" in out


def test_strip_keeps_a_clean_reply_untouched():
    clean = "Great job — your pronunciation is 88 out of 100! Now let's try a roleplay."
    assert strip_tool_call_leak(clean) == clean


def _run_stream(chunks: list[str]) -> str:
    async def _gen():
        for c in chunks:
            yield c

    async def _collect():
        return "".join([c async for c in sanitize_text_stream(_gen())])

    return asyncio.run(_collect())


def test_stream_drops_note_split_across_chunks():
    # the note arrives token-by-token after the real reply, then a clean tail
    out = _run_stream(["Nice try! ", "[PRONUNCIATION TEL", "EMETRY — INTERNAL DATA] ",
                       "overall_pron=88; result=PASS\n", "Now let's roleplay."])
    assert "PRONUNCIATION TELEMETRY" not in out
    assert "result=" not in out
    assert "Nice try!" in out
    assert "Now let's roleplay." in out


def test_stream_keeps_clean_text():
    out = _run_stream(["Hello there! ", "Ready to try the phrase?"])
    assert out == "Hello there! Ready to try the phrase?"
