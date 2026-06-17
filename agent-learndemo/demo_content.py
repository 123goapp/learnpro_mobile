"""Content-match check for Demo Learning practice / roleplay attempts.

The Azure score measures PRONUNCIATION only. A learner can mispronounce the
RIGHT words (low score, correct content) OR pronounce the WRONG words clearly
(high score, wrong content — e.g. STT "Gwe izer in ciq" scored 88/100). The demo
must NOT confirm an attempt as correct just because the pronunciation number is
high; it must also check the words actually match the target phrase.
Bug 2026-06-17 #2: "user nói sai yêu cầu nhưng điểm >70 vẫn xác nhận là đúng".

Pure module (no livekit / openai deps) so it unit-tests standalone — same
pattern as tool_call_sanitizer.py / stt_hallucination.py.
"""
from __future__ import annotations

import difflib
import re

_WORD_RE = re.compile(r"[a-z0-9']+")


def _tokens(s: str) -> list[str]:
    return _WORD_RE.findall((s or "").lower())


def content_matches(
    recognized: str,
    target: str,
    *,
    ratio_threshold: float = 0.6,
    overlap_threshold: float = 0.6,
) -> bool:
    """True if `recognized` plausibly says the `target` phrase.

    Lenient on purpose (STT is noisy + learners paraphrase slightly): passes if
    EITHER the sequence-similarity ratio OR the target-token overlap clears its
    threshold. Empty target → True (nothing to check). Empty recognized → False.
    """
    tgt = _tokens(target)
    rec = _tokens(recognized)
    if not tgt:
        return True
    if not rec:
        return False
    ratio = difflib.SequenceMatcher(None, " ".join(rec), " ".join(tgt)).ratio()
    overlap = len(set(rec) & set(tgt)) / len(set(tgt))
    return ratio >= ratio_threshold or overlap >= overlap_threshold
