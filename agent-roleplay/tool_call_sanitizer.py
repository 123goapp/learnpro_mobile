"""Strip leaked tool-call syntax from the agent's OUTBOUND text.

Bug (2026-06-02, mirrors the LearnPath Tab 1 fix): gpt-4o sometimes
verbalises a tool invocation into its assistant *content* instead of emitting
a structured tool call, e.g. it writes

    functions.end_roleplay(scores_json="...", feedback="...")
    check_tasks()

into the message body. Because the AgentSession forks the assistant content to
BOTH the TTS node (spoken) and the transcription node (the iOS chat bubble,
`sync_transcription=True`), the learner SEES — and may HEAR — the raw call.

NOTE — this is COMPLEMENTARY to `end_roleplay_safety` (the 2026-06-01 JSON
safety net): that layer detects a JSON-in-text blob in the raw
`conversation_item_added` content and RECOVERS behaviour (extract scores → fire
lesson.completed). This module instead SCRUBS the visible/spoken text of the
function-CALL syntax form so the learner never sees it. The two operate on
different streams and do not interfere: the safety net reads the original LLM
content (unaffected by our node overrides), while we only transform what is
forwarded to the room / TTS.

Kept module-level (no livekit / openai deps) so unit tests can exercise it
without spinning up the agent runtime — same pattern as stt_hallucination.py.
"""

from __future__ import annotations

import re
from typing import AsyncIterable, AsyncIterator


# Registered function_tool names the LLM can leak as text. Snake_case
# identifiers never occur in natural conversation, so matching them (when they
# look like a call / a `functions.`-namespaced reference) is safe.
TOOL_NAMES: tuple[str, ...] = (
    "end_roleplay",
    "check_tasks",
)

# A call start: optional OpenAI "functions." namespace prefix + tool name + "(".
_CALL_START = re.compile(
    r"(?:functions\.)?(?:%s)\s*\(" % "|".join(re.escape(n) for n in TOOL_NAMES)
)

# A namespaced reference WITHOUT a paren, e.g. a dangling "functions.end_roleplay".
# Only stripped when carrying the explicit `functions.` prefix — a bare tool
# name with no paren is left alone to avoid clobbering real prose.
_NAMESPACE_REF = re.compile(
    r"functions\.(?:%s)\b" % "|".join(re.escape(n) for n in TOOL_NAMES)
)

# Guard tokens used to decide how much trailing text a streaming filter must
# hold back in case a tool-call token straddles a chunk boundary.
_GUARD_TOKENS: tuple[str, ...] = tuple(
    "functions." + n + "(" for n in TOOL_NAMES
) + tuple(n + "(" for n in TOOL_NAMES)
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
        cut = _safe_emit_len(buf)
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
