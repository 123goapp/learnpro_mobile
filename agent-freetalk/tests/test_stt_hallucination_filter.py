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

from stt_hallucination import (
    is_likely_stt_hallucination,
    is_prompt_echo,
    _STT_HALLUCINATION_PATTERNS,
)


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


def test_live_stt_prompt_is_english_anchor():
    """Option 2 (2026-06-01): a Whisper `prompt=` is sent again, but as a
    NON-CONVERSATIONAL English VOCABULARY LIST.

    Why it came back: with no prompt at all, gpt-4o-transcribe lost its
    language anchor and transliterated SHORT utterances into random
    scripts/languages for BOTH English and native speech. LINAOI serves
    GLOBAL learners, so we anchor toward the universal TARGET language
    (English). The OLD instructional + greeting prompts must stay GONE —
    they echoed as phantom turns and (being natural phrases) couldn't be
    filtered without dropping real learners. A vocab list is safe because
    is_prompt_echo can drop its echo without false-dropping real speech."""
    # Old echo-prone prompts must NOT come back.
    assert "Bilingual English-learning conversation" not in AGENT_MAIN, (
        "OLD instructional prompt found — Whisper echoes it as a fake turn"
    )
    assert "Keep the original language; do NOT translate" not in AGENT_MAIN
    assert "Xin chào, bạn khỏe không?" not in AGENT_MAIN, (
        "OLD bilingual greeting sample is a natural phrase — must stay out"
    )
    # The NEW English-anchor prompt IS sent, as a vocab list.
    assert "stt_prompt" in AGENT_MAIN, "English-anchor stt_prompt must exist"
    assert "English conversation practice vocabulary" in AGENT_MAIN, (
        "the English-anchor vocab prompt text is missing"
    )
    # prompt= kwarg IS passed to the openai.STT(...) constructor.
    stt_idx = AGENT_MAIN.index("openai.STT(")
    stt_region = AGENT_MAIN[stt_idx : stt_idx + 900]
    assert "prompt=stt_prompt" in stt_region, "prompt= must be passed to STT"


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


# ── Dynamic prompt-echo (is_prompt_echo) — 2026-06-01 far-voice parity ─
#
# Ported from agent-learnpath / agent-roleplay. The static pattern list
# can't catch verbatim echoes of dynamic/sample prompt text, so
# is_prompt_echo matches a 6+ word contiguous chunk against the actual
# prompt. (Freetalk's live prompt is short, but the function + wiring are
# locked for parity and to cover any future longer prompt.)

_ECHO_PROMPT = (
    "This is a bilingual English conversation. The learner may speak "
    "Vietnamese or English. Keep the original language; do NOT translate."
)


def test_prompt_echo_drops_long_instructional_chunk():
    assert is_prompt_echo(
        "The learner may speak Vietnamese or English", _ECHO_PROMPT
    ) is True


def test_prompt_echo_keeps_short_legit_speech():
    for ok in ("Hello", "how are you", "I am from here"):
        assert is_prompt_echo(ok, _ECHO_PROMPT) is False, ok


def test_prompt_echo_keeps_unrelated_long_speech():
    assert is_prompt_echo(
        "I really enjoyed walking in the park this morning", _ECHO_PROMPT
    ) is False


def test_prompt_echo_safe_without_prompt():
    assert is_prompt_echo("anything at all here today", None) is False
    assert is_prompt_echo("", _ECHO_PROMPT) is False


# ── stt_node chokepoint lock (the REAL fix: stops bubble + LLM reply) ─
#
# The observer handler only blocks persistence. The phantom bubble + the
# LLM auto-reply both come from the AgentSession pipeline, upstream of
# that handler. The fix filters inside `stt_node`, the single point every
# transcript passes through before reaching the frontend or the LLM.


def test_agent_main_wires_prompt_echo():
    """Option 2: is_prompt_echo IS wired back into the live pipeline to drop
    Whisper's verbatim echo of the English-anchor vocab prompt. Safe because
    the prompt is a comma-separated word list no learner utters verbatim
    (min_words=6), so real speech is never false-dropped."""
    assert "is_prompt_echo(" in AGENT_MAIN
    assert "_stt_prompt" in AGENT_MAIN


def test_agent_subclasses_agent_with_stt_node_override():
    assert "class _FilteredAgent(Agent):" in AGENT_MAIN
    cls = AGENT_MAIN[AGENT_MAIN.index("class _FilteredAgent(Agent):") :]
    assert "async def stt_node(self" in cls
    node = cls[cls.index("async def stt_node(self") :]
    assert "is_likely_stt_hallucination(" in node
    assert "is_prompt_echo(" in node, "is_prompt_echo must be wired in stt_node"
    assert "Agent.default.stt_node(self" in node, "must delegate to default node"


def test_agent_instance_uses_filtered_subclass():
    """The entrypoint must instantiate _FilteredAgent, not bare Agent."""
    assert "agent = _FilteredAgent(" in AGENT_MAIN
    assert "    agent = Agent(" not in AGENT_MAIN, "must not use bare Agent()"


def test_observer_consults_both_filters():
    """The observer keeps the static instructional-phrase filter AND the
    English-anchor prompt-echo filter (defense in depth — stt_node is the
    primary chokepoint)."""
    assert "is_likely_stt_hallucination(text)" in AGENT_MAIN
    assert "is_prompt_echo(text, stt_prompt)" in AGENT_MAIN
