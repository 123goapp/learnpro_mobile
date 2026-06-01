"""Regression locks for the 2026-06-01 Whisper STT prompt-echo bug.

What happened:
  The Freetalk STT prompt was a multi-sentence INSTRUCTION:
    "Bilingual English-learning conversation. The learner often mixes
     English with Vietnamese. Keep the original language; do NOT
     translate."
  Whisper treats the prompt as a SAMPLE corpus, not an instruction.
  During silence / background noise, the model echoes the prompt back
  as if the user said it → iOS chat shows a phantom user bubble.

Two-layer defense (locked by these tests):

  1. **Filter** — `is_likely_stt_hallucination(text)` rejects any
     transcript containing the historical instructional phrases.

  2. **Short prompt** — the live `stt_prompt` is no longer a sentence
     of instructions but a brief sample phrase. Lock that the
     instructional patterns are GONE from the source so a future
     refactor can't re-introduce them.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from stt_hallucination import is_likely_stt_hallucination, _STT_HALLUCINATION_PATTERNS


AGENT_MAIN = (Path(__file__).resolve().parent.parent / "agent_main.py").read_text(
    encoding="utf-8"
)


# ── Filter behavior ──────────────────────────────────────────────────


def test_filter_drops_old_freetalk_prompt_full_echo():
    """The exact phrase reported by the user — Whisper echoed the
    entire instructional prompt as a user turn. Filter must catch it."""
    text = (
        "Bilingual English-learning conversation. The learner often mixes "
        "English with Vietnamese (Tiếng Việt). Keep the original language; "
        "do NOT translate."
    )
    assert is_likely_stt_hallucination(text) is True


def test_filter_drops_old_roleplay_prompt():
    text = (
        "English conversation roleplay. The learner practices English. "
        "Scenario: Ordering Coffee. Keep the original language; do NOT translate."
    )
    assert is_likely_stt_hallucination(text) is True


def test_filter_drops_old_learnpath_prompt():
    text = (
        "This is a bilingual English lesson. The learner may speak Vietnamese "
        "or English. Lesson: Daily Greetings."
    )
    assert is_likely_stt_hallucination(text) is True


def test_filter_drops_partial_echo():
    """Whisper sometimes echoes a SLICE of the prompt — only the most
    distinctive phrase. The filter must still catch it."""
    assert is_likely_stt_hallucination("keep the original language") is True
    assert is_likely_stt_hallucination("do not translate") is True
    assert is_likely_stt_hallucination("The learner often mixes English") is True


def test_filter_is_case_insensitive():
    """Whisper's casing varies (sometimes Title Case, sometimes lower).
    Don't let a case-flip slip the filter."""
    assert is_likely_stt_hallucination("DO NOT TRANSLATE") is True
    assert is_likely_stt_hallucination("do not translate") is True
    assert is_likely_stt_hallucination("Do Not Translate") is True


def test_filter_accepts_real_user_speech():
    """Critical: real learner speech must NEVER hit the filter.
    These are typical Freetalk utterances."""
    legit = [
        "Hi! How are you today?",
        "Tôi đang học tiếng Anh.",
        "I want to talk about my weekend.",
        "Bạn có thích phim không?",
        "Yes, I'm busy today.",
        "I like pop music.",
        "Let me think about it.",
        "Hello, how are you?",  # close to sample but no instructional phrase
        "Tôi đang relax một chút.",
    ]
    for utterance in legit:
        assert is_likely_stt_hallucination(utterance) is False, (
            f"False positive on legitimate user speech: {utterance!r}"
        )


def test_filter_treats_empty_or_whitespace_as_hallucination():
    """Empty STT result is treated as no speech (drop). Whitespace-only
    likewise — saves a downstream `if not text` check."""
    assert is_likely_stt_hallucination("") is True
    assert is_likely_stt_hallucination("   ") is True
    assert is_likely_stt_hallucination("\n\t") is True


# ── Pattern table integrity ──────────────────────────────────────────


def test_pattern_table_lists_critical_phrases():
    """Every historical instructional phrase across all three agents
    MUST appear in the filter list. Adding a new STT prompt? Add its
    distinctive instruction phrases here too."""
    expected_subset = {
        "bilingual english-learning conversation",
        "keep the original language",
        "do not translate",
        "the learner often mixes",
        "english conversation roleplay",
        "this is a bilingual english lesson",
    }
    actual = set(_STT_HALLUCINATION_PATTERNS)
    missing = expected_subset - actual
    assert not missing, f"Missing patterns: {missing}"


def test_pattern_strings_are_lowercase():
    """Patterns are matched against `text.lower()`. Mixed-case patterns
    would silently never match."""
    for p in _STT_HALLUCINATION_PATTERNS:
        assert p == p.lower(), f"Pattern not lowercase: {p!r}"


# ── Live agent code uses short prompt + filter ───────────────────────


def test_live_stt_prompt_is_NOT_the_old_instructional_sentence():
    """If the live prompt regresses to the long instructional form,
    Whisper will start echoing it again — even with the filter as a
    safety net, prompt brevity matters for echo frequency."""
    # The OLD prompt has 5+ instructional phrases. The new one is a
    # short bilingual sample.
    assert "Bilingual English-learning conversation" not in AGENT_MAIN, (
        "OLD instructional prompt found in agent source — Whisper will "
        "echo it back as a fake user turn"
    )
    assert "Keep the original language; do NOT translate" not in AGENT_MAIN
    # The replacement uses sample text instead
    assert re.search(
        r'stt_prompt\s*=\s*["\']Xin chào.*Hello.*how are you',
        AGENT_MAIN,
        re.DOTALL,
    ), "Expected new short bilingual sample prompt"


def test_on_user_transcribed_calls_filter_before_persist():
    """Filter MUST run before `persist_user_turn` / `record_user_turn`
    / `_persist_then_summary`. Otherwise the phantom hits DB + iOS."""
    idx = AGENT_MAIN.find('@session.on("user_input_transcribed")')
    assert idx > 0
    region = AGENT_MAIN[idx : idx + 1500]
    filter_idx = region.find("is_likely_stt_hallucination")
    persist_idx = region.find("persist_user_turn")
    assert 0 < filter_idx < persist_idx, (
        "is_likely_stt_hallucination must be called BEFORE persist_user_turn"
    )
