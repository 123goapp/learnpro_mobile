"""JSON-in-text safety net for the `end_roleplay` tool.

When the LLM writes `end_roleplay`'s arguments as a TEXT bubble instead
of invoking the structured tool call, the tool never fires →
`lesson.completed` never emits → iOS sits on the roleplay screen
forever showing raw JSON noise.

This module:
  * detects the JSON-in-text pattern with a permissive regex set,
  * extracts whatever scores / highlights / suggestions / errors it
    can, falling back to safe defaults so the caller can emit
    `lesson.completed` unconditionally.

Pure functions, no livekit / DB / network dependencies — keeps the
unit tests fast and isolated from runtime stubs.
"""

from __future__ import annotations

import json
import re
from typing import Any

_JSON_FENCE_RE = re.compile(
    r"```(?:json)?\s*(\{[\s\S]*?\})\s*```", re.IGNORECASE
)
_BARE_OBJECT_RE = re.compile(
    r"\{[\s\S]*?\"(?:comm|grammar|vocab)_score\"[\s\S]*?\}"
)
_SCORE_KEYS = ("comm_score", "grammar_score", "vocab_score")


def looks_like_end_roleplay_json(text: str) -> bool:
    """True if the assistant message appears to contain `end_roleplay`
    arguments as text rather than as a proper tool call.

    Conservative on purpose: matches both a fenced code block and a
    bare `{ ... "comm_score" ... }` object, plus a hard fallback that
    flags the literal occurrence of two of the three score-key names —
    catches partial / truncated dumps too.
    """
    if not text:
        return False
    if _JSON_FENCE_RE.search(text):
        return True
    if _BARE_OBJECT_RE.search(text):
        return True
    hits = sum(1 for k in _SCORE_KEYS if f'"{k}"' in text)
    return hits >= 2


def extract_end_roleplay_payload(text: str) -> dict[str, Any]:
    """Best-effort extraction of the `end_roleplay` argument shape from
    JSON-in-text. Always returns a complete payload with safe defaults
    so the caller can emit `lesson.completed` unconditionally.

    Output shape mirrors what `agent_main.end_roleplay` builds:
        comm_score, grammar_score, vocab_score  (clamped 0-100, default 70)
        highlights      list[str]               default []
        errors          list[dict | Any]        default []
        suggestions     list[str]               default []
    """
    payload: dict[str, Any] = {
        "comm_score": 70,
        "grammar_score": 70,
        "vocab_score": 70,
        "highlights": [],
        "errors": [],
        "suggestions": [],
    }
    raw_json: str | None = None
    fence = _JSON_FENCE_RE.search(text)
    if fence:
        raw_json = fence.group(1)
    else:
        bare = _BARE_OBJECT_RE.search(text)
        if bare:
            raw_json = bare.group(0)
    if not raw_json:
        return payload
    try:
        obj = json.loads(raw_json)
    except json.JSONDecodeError:
        return payload
    if not isinstance(obj, dict):
        return payload

    for k in _SCORE_KEYS:
        v = obj.get(k)
        if isinstance(v, (int, float)):
            payload[k] = max(0, min(100, int(v)))
    if isinstance(obj.get("highlights"), list):
        payload["highlights"] = [str(x) for x in obj["highlights"]]
    if isinstance(obj.get("suggestions"), list):
        payload["suggestions"] = [str(x) for x in obj["suggestions"]]
    errs = obj.get("errors_json", obj.get("errors"))
    if isinstance(errs, str):
        try:
            parsed = json.loads(errs)
            if isinstance(parsed, list):
                payload["errors"] = parsed
        except json.JSONDecodeError:
            pass
    elif isinstance(errs, list):
        payload["errors"] = errs
    return payload
