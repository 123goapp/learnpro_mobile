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

# A NARRATED / markdown directive leak — a SECOND leak shape (2026-06-03). Instead
# of the call SYNTAX `end_roleplay(...)`, gpt-4o sometimes parrots the prompt's
# own "INVOKE `end_roleplay` with:" wording and dumps the arguments as a markdown
# bullet list, e.g.:
#       INVOKE `end_roleplay` with:
#       - `comm_score`: 90
#       - `grammar_score`: 95
#       - `vocab_score`: 95
# The snake_case tool name never appears in learner-facing prose, so a line that
# carries it at LINE START (optionally after an INVOKE/CALL verb) PLUS any
# immediately-following markdown bullet "argument" lines is a leak. This form is
# always terminal (the closing evaluation), so removing the header line + its
# contiguous bullet block is safe and never touches surrounding prose.
_DIRECTIVE_LEAK = re.compile(
    r"(?im)^[ \t]*"
    r"(?:(?:please[ \t]+)?(?:invoke|call|use|execute|run)[ \t]+)?"
    r"`?(?:functions\.)?(?:%s)`?[^\n]*"               # header line w/ tool name
    r"(?:\n[ \t]*[-*•][ \t]*[^\n]*)*"            # trailing bullet arg lines
    % "|".join(re.escape(n) for n in TOOL_NAMES)
)

# A still-forming directive header at a chunk boundary, e.g. "INVOKE `end_"
# (the verb has arrived but the tool name is only partial). Used by the
# streaming filter to hold back the whole line until it can confirm/deny.
_DIRECTIVE_PREFIX = re.compile(
    r"(?i)(?:please[ \t]+)?(?:invoke|call|use|execute|run)[ \t]+"
    r"`?(?:functions\.)?[a-z_]*"
)

# Guard tokens used to decide how much trailing text a streaming filter must
# hold back in case a tool-call token straddles a chunk boundary.
_GUARD_TOKENS: tuple[str, ...] = (
    tuple("functions." + n + "(" for n in TOOL_NAMES)
    + tuple(n + "(" for n in TOOL_NAMES)
    + tuple("functions." + n for n in TOOL_NAMES)
    # Bare snake_case names too — so a forming "end_rol…" tail is held back even
    # in the NARRATED leak form (where no "(" follows the name).
    + tuple(TOOL_NAMES)
)
_MAX_GUARD = max(len(t) for t in _GUARD_TOKENS)

# ── Bare end_roleplay JSON PAYLOAD leaked as content (2026-06-14) ──────────────
# Biến thể KHÁC `_CALL_START`/`_DIRECTIVE_LEAK`: LLM nhả thẳng OBJECT JSON tham số
# của end_roleplay (`{ "highlights": [...], "errors_json": "...", "comm_score": 90,
# ... }`) — KHÔNG có `end_roleplay(` lẫn `INVOKE`. Nhận diện bằng signature key
# `errors_json`/`*_score` (KHÔNG bao giờ xuất hiện trong hội thoại roleplay → xoá
# an toàn). Bổ trợ cho `end_roleplay_safety` (lớp đó RECOVER/trigger end; lớp này
# SCRUB khỏi bubble/TTS).
_END_RP_SIGNATURE = re.compile(
    r'"(?:errors_json|comm_score|grammar_score|vocab_score)"'
)
_END_RP_FENCE = re.compile(r"```(?:json)?\s*\{[\s\S]*?\}\s*```", re.IGNORECASE)


def _scan_balanced_braces(text: str, pos: int) -> tuple[int, bool]:
    """Như `_scan_balanced` nhưng cho `{`…`}` (object JSON). Tôn trọng chuỗi/escape
    nên `{`/`}` bên trong giá trị string (vd `errors_json`) không tính."""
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
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return j + 1, True
        j += 1
    return n, False


def _remove_end_rp_json(text: str) -> str:
    """Xoá payload JSON end_roleplay rò ra content: fenced ```json {...}``` HOẶC
    object `{...}` trần CÓ signature key. Giữ nguyên prose xung quanh."""
    if not _END_RP_SIGNATURE.search(text):
        return text

    def _fence_sub(m: "re.Match[str]") -> str:
        return "" if _END_RP_SIGNATURE.search(m.group(0)) else m.group(0)

    text = _END_RP_FENCE.sub(_fence_sub, text)
    out: list[str] = []
    i = 0
    while True:
        b = text.find("{", i)
        if b < 0:
            out.append(text[i:])
            break
        end, complete = _scan_balanced_braces(text, b + 1)
        if complete and _END_RP_SIGNATURE.search(text[b:end]):
            out.append(text[i:b])  # bỏ cả object
            i = end
        else:
            out.append(text[i : b + 1])
            i = b + 1
    return "".join(out)


def _end_rp_json_hold(buf: str) -> int:
    """Index để GIỮ LẠI payload JSON end_roleplay đang/đã hình thành (streaming
    không nhả ra trước final flush); -1 nếu không có. Giữ từ `{`/fence mở object."""
    m = _END_RP_SIGNATURE.search(buf)
    if m:
        start = max(buf.rfind("```", 0, m.start()), buf.rfind("{", 0, m.start()))
        return start if start >= 0 else m.start()
    # `{` chưa đóng + nhìn giống JSON (`{ "...`) hoặc vừa tới cuối buffer → giữ.
    b = buf.find("{")
    while b >= 0:
        end, complete = _scan_balanced_braces(buf, b + 1)
        if not complete:
            if re.match(r'\{\s*("|$)', buf[b : b + 12]):
                return b
            break
        b = buf.find("{", end)
    return -1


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


def _remove_directive_leaks(text: str, *, only_terminated: bool = False) -> str:
    """Remove narrated/bulleted tool-directive leaks (see `_DIRECTIVE_LEAK`).
    When `only_terminated` is True (streaming), a match that runs to the very
    END of `text` is LEFT in place — more bullet lines may still arrive — so the
    caller can hold it back and re-evaluate on the next chunk."""
    n = len(text)

    def _sub(m: "re.Match[str]") -> str:
        if only_terminated and m.end() == n:
            return m.group(0)
        return ""

    return _DIRECTIVE_LEAK.sub(_sub, text)


def _directive_leak_at_eos(text: str) -> int:
    """Start index of a directive leak whose match touches end-of-text (so it
    could still be growing), or -1. The streaming filter holds back from here."""
    start = -1
    for m in _DIRECTIVE_LEAK.finditer(text):
        if m.end() == len(text):
            start = m.start()
    return start


def _directive_prefix_hold(buf: str) -> int:
    """Index of a still-forming directive header on the final (un-terminated)
    line, e.g. a trailing "INVOKE `end_". -1 when the last line is not a
    directive-in-progress."""
    nl = buf.rfind("\n")
    line = buf[nl + 1:]
    stripped = line.lstrip(" \t")
    if stripped and _DIRECTIVE_PREFIX.fullmatch(stripped):
        return nl + 1 + (len(line) - len(stripped))
    return -1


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
    cleaned = _remove_directive_leaks(cleaned)
    cleaned = _remove_end_rp_json(cleaned)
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
        next chunk boundary, and
    (3) a narrated directive leak — either a complete-but-still-growing
        "INVOKE `tool` …" block, or a half-typed header on the final line."""
    holds: list[int] = []
    inc = _incomplete_call_start(buf)
    if inc >= 0:
        holds.append(inc)
    d = _directive_leak_at_eos(buf)
    if d >= 0:
        holds.append(d)
    p = _directive_prefix_hold(buf)
    if p >= 0:
        holds.append(p)
    e = _end_rp_json_hold(buf)
    if e >= 0:
        holds.append(e)
    if holds:
        return min(holds)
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
        # Drop any directive leak already terminated by a following prose line;
        # a still-growing tail is left for the next iteration / final flush.
        buf = _remove_directive_leaks(buf, only_terminated=True)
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
