"""Regression: Demo Learning auto-ends right after the wrap-up (2026-06-12).

Bug: after the tutor speaks the Step-5 wrap-up, iOS needed ONE MORE learner
utterance (and an agent reply) before `lesson.completed` fired and the Result
screen appeared. Root cause = the LLM is unreliable at emitting the SILENT
`end_demo` tool call in the SAME turn as the spoken wrap-up; it speaks, stops,
and only calls the tool one turn later. The existing text-leak fallback only
catches `end_demo(...)` written literally — not the common case where the model
emits neither the tool nor the leak.

Fix: a deterministic end-of-demo sentinel `[[DEMO_DONE]]`.
  - prompt: append the marker as the very last line of the wrap-up message.
  - sanitizer: strip it from BOTH the spoken audio and the iOS bubble (streaming
    + full-text), holding back partial sentinels at chunk boundaries.
  - agent: conversation_item_added sees it on the RAW assistant turn (post-LLM,
    pre-sanitise) and fires lesson.completed after TTS playout — no extra turn.

What must NOT regress: the sentinel is never spoken/shown; it IS detected;
partial straddling chunks are held; the hook + prompt stay wired.
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from tool_call_sanitizer import (
    DEMO_DONE_SENTINEL,
    looks_like_demo_done,
    sanitize_text_stream,
    strip_tool_call_leak,
)

AGENT_DIR = Path(__file__).resolve().parent.parent


async def _collect(chunks: list[str]) -> str:
    async def _src():
        for c in chunks:
            yield c

    out: list[str] = []
    async for piece in sanitize_text_stream(_src()):
        out.append(piece)
    return "".join(out)


def _stream(chunks: list[str]) -> str:
    return asyncio.run(_collect(chunks))


# ── detection ───────────────────────────────────────────────────────────────
def test_detects_sentinel_on_raw_turn():
    assert looks_like_demo_done("Great job today!\n\n[[DEMO_DONE]]") is True
    assert looks_like_demo_done("Great job today! See you next time.") is False
    assert looks_like_demo_done("") is False


# ── full-text scrub ─────────────────────────────────────────────────────────
def test_strip_removes_sentinel_keeps_wrapup():
    raw = "You did great today. Keep practising tomorrow!\n\n[[DEMO_DONE]]"
    cleaned = strip_tool_call_leak(raw)
    assert DEMO_DONE_SENTINEL not in cleaned
    assert "You did great today." in cleaned
    assert "Keep practising tomorrow!" in cleaned


# ── streaming scrub (the path that actually reaches TTS + bubble) ────────────
def test_stream_strips_sentinel_single_chunk():
    out = _stream(["Wonderful work! [[DEMO_DONE]]"])
    assert DEMO_DONE_SENTINEL not in out
    assert "Wonderful work!" in out


def test_stream_holds_partial_sentinel_across_chunks():
    # The marker is split so a naive filter would emit "[[DEMO_" before knowing
    # it is the sentinel. It must never reach the learner.
    out = _stream(["See you soon! ", "[[DEMO", "_DONE]]"])
    assert "[[" not in out
    assert "DEMO" not in out
    assert "See you soon!" in out


def test_stream_does_not_eat_normal_brackets():
    # A real (non-sentinel) bracket phrase must survive.
    out = _stream(["Use it like this: [your name]."])
    assert "[your name]" in out


# ── source-lock: hook + prompt stay wired ───────────────────────────────────
def test_agent_hook_detects_sentinel():
    src = (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
    assert "looks_like_demo_done" in src
    # auto-end hook fires on EITHER the leaked tool text OR the sentinel
    assert "looks_like_demo_done(text)" in src


def test_prompt_instructs_sentinel_at_end_of_wrapup():
    src = (AGENT_DIR / "prompt_builder.py").read_text(encoding="utf-8")
    assert "[[DEMO_DONE]]" in src
    # the demo must NOT wait for the learner after the wrap-up
    assert "do NOT wait for the learner" in src
