"""Strip leaked tool-call syntax from the agent's OUTBOUND text.

Bug (2026-06-02, LearnPath Tab 1): the LLM (gpt-4o) sometimes verbalises a
tool invocation into its assistant *content* instead of emitting a structured
tool call, e.g. it writes

    functions.end_lesson(ai_summary="Bạn làm rất tốt phần học từ vựng...")

into the message body. Because the AgentSession forks the assistant content to
BOTH the TTS node (spoken) and the transcription node (the iOS chat bubble,
`sync_transcription=True`), the learner SEES — and may HEAR — the raw function
call appended after the real summary. Reported as: "AI phản hồi cả prompt trong
tin nhắn".

The proper tool call still fires (or the deterministic SUMMARY auto-end
fallback closes the lesson), so this module is purely about scrubbing the
leaked *text* so it never reaches the learner.

Kept module-level (no livekit / openai deps) so unit tests can exercise it
without spinning up the agent runtime — same pattern as stt_hallucination.py.
"""

from __future__ import annotations

import re
from typing import AsyncIterable, AsyncIterator


# Registered function_tool names the LLM can leak as text. Snake_case
# identifiers never occur in natural tutoring prose, so matching them (when
# they look like a call / a `functions.`-namespaced reference) is safe.
TOOL_NAMES: tuple[str, ...] = (
    "end_lesson",
    "end_demo",  # the demo agent's only end tool — strip it from TTS if the
    # LLM leaks it as text (Bug 2026-06-05); was missing → user could hear it.
    "advance_to_next_step",
    "skip_current_item",
    "record_attempt",
    "report_pronunciation_score",
)

# A call start: optional OpenAI "functions." namespace prefix + tool name + "(".
_CALL_START = re.compile(
    r"(?:functions\.)?(?:%s)\s*\(" % "|".join(re.escape(n) for n in TOOL_NAMES)
)

# A namespaced reference WITHOUT a paren, e.g. a dangling "functions.end_lesson".
# Only stripped when carrying the explicit `functions.` prefix — a bare tool
# name with no paren is left alone to avoid clobbering real prose.
_NAMESPACE_REF = re.compile(
    r"functions\.(?:%s)\b" % "|".join(re.escape(n) for n in TOOL_NAMES)
)

# Deterministic end-of-demo sentinel (2026-06-12). The demo LLM is unreliable at
# emitting a SILENT `end_demo` tool call in the SAME turn as the spoken wrap-up —
# it tends to speak the wrap-up, stop, and only call the tool one turn later
# (after the learner speaks again), so iOS needs an extra user utterance before
# the Result screen appears. Models ARE reliable at appending a fixed literal at
# the END of a message, so the prompt now instructs the tutor to end the Step-5
# wrap-up with this marker; the streaming sanitizer strips it from BOTH the
# spoken audio and the iOS bubble, while the agent's conversation_item_added hook
# sees it on the RAW assistant turn and fires `lesson.completed` immediately.
DEMO_DONE_SENTINEL = "[[DEMO_DONE]]"


def looks_like_demo_done(text: str) -> bool:
    """True when an assistant turn carries the end-of-demo sentinel (raw text,
    pre-sanitisation). Used by the agent to auto-end right after the wrap-up."""
    return isinstance(text, str) and DEMO_DONE_SENTINEL in text


# Internal per-turn system note (Bug 2026-06-17 #3). The agent injects a compact
# data note that begins with this label so the tutor knows the score/result; the
# label is single-line. gpt-5-mini sometimes ECHOES system content into its reply
# → the learner sees "[PRONUNCIATION TELEMETRY …]" in the bubble. We scrub any
# leaked note line from BOTH outbound text forks (tts + transcription).
_INTERNAL_NOTE_START = "[PRONUNCIATION TELEMETRY"
_INTERNAL_NOTE_RE = re.compile(r"\[PRONUNCIATION TELEMETRY\b[^\n]*")
_INTERNAL_NOTE_LINE_RE = re.compile(r"\[PRONUNCIATION TELEMETRY\b[^\n]*\n")


def _strip_internal_notes(text: str) -> str:
    """Remove any leaked internal telemetry-note text (to end of its line)."""
    return _INTERNAL_NOTE_RE.sub("", text)


# Guard tokens used to decide how much trailing text a streaming filter must
# hold back in case a tool-call token (or the sentinel) straddles a chunk
# boundary.
_GUARD_TOKENS: tuple[str, ...] = (
    tuple("functions." + n + "(" for n in TOOL_NAMES)
    + tuple(n + "(" for n in TOOL_NAMES)
    + (DEMO_DONE_SENTINEL, _INTERNAL_NOTE_START)
)
_MAX_GUARD = max(len(t) for t in _GUARD_TOKENS)


def _scan_balanced(text: str, pos: int) -> tuple[int, bool]:
    """Scan from `pos` (the index just after an opening '(') to the matching
    ')'. Respects single/double quoted strings and backslash escapes inside
    them. Returns (index_after_close, complete?). When the text runs out
    before the parens balance, complete? is False."""
    depth = 1
    j = pos
    in_str: str | None = None
    n = len(text)
    while j < n:
        ch = text[j]
        if in_str is not None:
            if ch == "\\":
                j += 2
                continue
            if ch == in_str:
                in_str = None
        elif ch in ('"', "'"):
            in_str = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return j + 1, True
        j += 1
    return n, False


def _remove_complete_calls(text: str) -> str:
    """Remove every BALANCED `(functions.)?tool(...)` span from `text`.
    An unbalanced trailing start (parens not yet closed) is left in place so a
    streaming caller can wait for the rest."""
    out: list[str] = []
    i = 0
    m = _CALL_START.search(text, i)
    while m:
        end, complete = _scan_balanced(text, m.end())
        if not complete:
            break  # incomplete tail — leave from i onward untouched
        out.append(text[i:m.start()])
        i = end
        m = _CALL_START.search(text, i)
    out.append(text[i:])
    return "".join(out)


def _incomplete_call_start(text: str) -> int:
    """Index of an unbalanced tool-call start (a `tool(` whose ')' hasn't
    arrived yet), or -1 when every start is balanced."""
    m = _CALL_START.search(text)
    while m:
        end, complete = _scan_balanced(text, m.end())
        if not complete:
            return m.start()
        m = _CALL_START.search(text, end)
    return -1


def strip_tool_call_leak(text: str) -> str:
    """Synchronous full-text scrub: drop complete tool-call spans, any
    unbalanced trailing call start, and dangling `functions.tool` references.
    Collapses the whitespace left behind so the bubble reads naturally."""
    if not text:
        return text
    cleaned = _remove_complete_calls(text)
    inc = _incomplete_call_start(cleaned)
    if inc >= 0:
        cleaned = cleaned[:inc]
    cleaned = _NAMESPACE_REF.sub("", cleaned)
    cleaned = cleaned.replace(DEMO_DONE_SENTINEL, "")
    cleaned = _strip_internal_notes(cleaned)
    # Tidy whitespace orphaned by the removal (e.g. trailing newlines / spaces
    # that preceded the leaked call).
    cleaned = re.sub(r"[ \t]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.rstrip()


def _safe_emit_len(buf: str) -> int:
    """How many leading chars of `buf` are safe to emit now. Holds back:
    (1) everything from an unbalanced tool-call start onward, and
    (2) a trailing partial that could still grow into a guard token across the
        next chunk boundary."""
    inc = _incomplete_call_start(buf)
    if inc >= 0:
        return inc
    # Hold the longest suffix that is a prefix of some guard token.
    max_k = min(len(buf), _MAX_GUARD)
    for k in range(max_k, 0, -1):
        suffix = buf[-k:]
        if any(tok.startswith(suffix) for tok in _GUARD_TOKENS):
            return len(buf) - k
    return len(buf)


async def sanitize_text_stream(src: AsyncIterable[str]) -> AsyncIterator[str]:
    """Streaming scrub for tts_node / transcription_node: removes leaked
    tool-call syntax while preserving incremental delivery (low TTS latency).
    Holds back only the minimal tail that could be the start of a leak."""
    buf = ""
    async for chunk in src:
        if not isinstance(chunk, str) or not chunk:
            continue
        buf += chunk
        buf = _remove_complete_calls(buf)
        buf = buf.replace(DEMO_DONE_SENTINEL, "")
        # Drop any COMPLETE leaked telemetry-note line (has its trailing newline).
        buf = _INTERNAL_NOTE_LINE_RE.sub("", buf)
        cut = _safe_emit_len(buf)
        # Hold back an INCOMPLETE note (label seen, newline not yet) so a partial
        # never reaches the bubble; the final flush strips a note with no newline.
        ni = buf.find(_INTERNAL_NOTE_START)
        if ni >= 0:
            cut = min(cut, ni)
        if cut > 0:
            head, buf = buf[:cut], buf[cut:]
            # Drop any dangling namespace ref inside the flushed head.
            head = _NAMESPACE_REF.sub("", head)
            if head:
                yield head
    # Final flush: strip whatever leak fragment is left in the tail.
    tail = strip_tool_call_leak(buf)
    if tail:
        yield tail
