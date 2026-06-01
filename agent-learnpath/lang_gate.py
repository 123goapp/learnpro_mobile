"""Language gate — chỉ trigger pronunciation eval khi user nói English.

Replaces TS agent's cld3-asm with lingua-language-detector (pure Python).
Behaviour matches TS thresholds.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass

try:
    from lingua import Language, LanguageDetectorBuilder
    _LINGUA_AVAILABLE = True
except ImportError:  # pragma: no cover
    _LINGUA_AVAILABLE = False

log = logging.getLogger("agent.lang_gate")

_NORMALIZE_RE = re.compile(r"[^\w'’\-\s]", re.UNICODE)
_WS_RE = re.compile(r"\s+")

_detector = None


def _get_detector():
    global _detector
    if _detector is None and _LINGUA_AVAILABLE:
        _detector = (
            LanguageDetectorBuilder.from_languages(
                Language.ENGLISH,
                Language.VIETNAMESE,
                Language.JAPANESE,
                Language.KOREAN,
                Language.CHINESE,
                Language.THAI,
                Language.INDONESIAN,
                Language.SPANISH,
                Language.FRENCH,
                Language.GERMAN,
                Language.PORTUGUESE,
                Language.ARABIC,
            )
            .with_minimum_relative_distance(0.0)
            .build()
        )
    return _detector


def _normalize(text: str) -> str:
    cleaned = _NORMALIZE_RE.sub(" ", text)
    return _WS_RE.sub(" ", cleaned).strip()


@dataclass
class LangDecision:
    should_evaluate: bool
    language: str
    probability: float
    is_reliable: bool
    reason: str


def should_evaluate_english(
    text: str,
    *,
    threshold: float = 0.65,
    fail_open: bool = False,
) -> LangDecision:
    """Decide whether to send `text` to Azure pronunciation eval.

    Logic:
    - empty → don't eval
    - lingua not available → fail-open or fail-closed depending on flag
    - language != en → don't eval
    - probability >= threshold (with short-text leniency) → eval
    """
    normalized = _normalize(text)
    if not normalized:
        return LangDecision(False, "und", 0, False, "empty_text")

    detector = _get_detector()
    if detector is None:
        return LangDecision(fail_open, "und", 0, False, "detector_unavailable")

    try:
        confidence_values = detector.compute_language_confidence_values(normalized)
        top = max(confidence_values, key=lambda c: c.value) if confidence_values else None
        if top is None:
            return LangDecision(fail_open, "und", 0, False, "no_result")

        lang_code = top.language.iso_code_639_1.name.lower()  # e.g. "en"
        probability = float(top.value)
        word_count = len(normalized.split())
        # Short text leniency (matches TS agent behaviour)
        is_short_english = word_count <= 5 and lang_code == "en" and probability >= threshold
        is_reliable = probability >= 0.75 or word_count >= 6
        should = lang_code == "en" and probability >= threshold and (is_reliable or is_short_english)

        return LangDecision(
            should_evaluate=should,
            language=lang_code,
            probability=probability,
            is_reliable=is_reliable,
            reason="english_detected" if should else "not_english",
        )
    except Exception as e:  # noqa: BLE001
        log.exception("lang detection failed: %s", e)
        return LangDecision(fail_open, "und", 0, False, "exception")
