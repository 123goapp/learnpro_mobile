"""Whisper STT prompt-hallucination filter.

OpenAI Realtime / Whisper occasionally echoes the `prompt=` text we
pass to `openai.STT(...)` back as a "final" user transcript when the
audio buffer contains silence / mic noise / unintelligible fragments.
iOS surfaces it as a phantom user bubble (bug 2026-06-01).

Defense: keep prompts short + non-instructional AND drop transcripts
that look like instructional prompt-echoes.

Kept module-level (no livekit / httpx deps) so unit tests can exercise
it without spinning up the agent runtime.
"""

from __future__ import annotations

import re


_STT_HALLUCINATION_PATTERNS: tuple[str, ...] = (
    "bilingual english-learning conversation",
    "the learner often mixes",
    "the learner may speak vietnamese or english",
    "keep the original language",
    "do not translate",
    "english conversation roleplay",
    "the learner practices english",
    "this is a bilingual english lesson",
)


def is_likely_stt_hallucination(text: str) -> bool:
    """True when STT transcript looks like an echo of our prompt text
    rather than real user speech. Real learners don't say 'Bilingual
    English-learning conversation' out loud."""
    if not text or not text.strip():
        return True
    lower = text.lower()
    return any(p in lower for p in _STT_HALLUCINATION_PATTERNS)


def _normalize_for_echo(s: str) -> str:
    """Lowercase, strip punctuation, collapse whitespace — so a transcript
    and the prompt compare on words only ('Hello, My name is.' == 'hello my
    name is')."""
    s = s.lower()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def is_prompt_echo(text: str, prompt: str | None, min_words: int = 6) -> bool:
    """True when `text` is a long contiguous echo of the STT bias `prompt`.

    The static patterns above only catch fixed instructional phrases. But
    the prompt also contains the per-lesson vocab list (e.g. "Hello, My
    name is, Nice to meet you, I am from, How are you"), which Whisper
    echoes verbatim as a 'final' transcript on far / silent / noisy audio
    — producing a phantom user bubble that the pattern list can't catch
    because the vocab is dynamic.

    We match the transcript against the actual prompt instead. To avoid
    dropping real short utterances that legitimately appear in the prompt
    ("Hello", "Nice to meet you"), require at least `min_words` words: a
    learner echoing 6+ consecutive words of the instructional prompt in a
    single breath is implausible, but it is the exact signature of a
    prompt echo.
    """
    if not text or not prompt:
        return False
    nt = _normalize_for_echo(text)
    if len(nt.split()) < min_words:
        return False
    return nt in _normalize_for_echo(prompt)


# ── Non-English-script detector (for English-only STT profiles) ──────────
#
# LINAOI serves global learners — Japanese, Korean, Chinese, Vietnamese,
# Thai, Indonesian, Arabic, Russian, Spanish, French, etc. When a learner
# is in an English-only profile (Tab 3 LearnPath / RolePlay bottom-bar)
# but speaks their native language mid-session, we want to silently drop
# the turn rather than feed mangled text to an English-grading LLM.
#
# Strategy: filter only characters from scripts that ARE NOT used to
# write English. We CANNOT filter Latin-script foreign speech (Spanish /
# French / Italian / Portuguese) without false-dropping English loanwords
# ("café", "naïve", "jalapeño", "fiancée"). For Latin-script foreign
# speech we rely on Whisper's `language="en"` pin to phonetically force
# the transcription toward English-sounding output.
#
# Vietnamese is the one Latin-script exception we DO filter: tone-stacked
# vowels (`ạằẳẵặấầẩẫậ…`) + `đ`/`Đ` are uniquely Vietnamese and never
# appear in English loanwords — so they're safe to flag without false
# positives on common Anglicized terms.
_NON_ENGLISH_SCRIPT_RE = re.compile(
    "["
    "぀-ゟ"     # Hiragana (Japanese)
    "゠-ヿ"     # Katakana (Japanese)
    "一-鿿"     # CJK Unified Ideographs (Chinese / Japanese kanji)
    "㐀-䶿"     # CJK Unified Ideographs Extension A
    "가-힯"     # Hangul Syllables (Korean)
    "ᄀ-ᇿ"     # Hangul Jamo
    "㄰-㆏"     # Hangul Compatibility Jamo
    "؀-ۿ"     # Arabic
    "ݐ-ݿ"     # Arabic Supplement
    "ﭐ-﷿"     # Arabic Presentation Forms-A
    "ﹰ-﻿"     # Arabic Presentation Forms-B
    "֐-׿"     # Hebrew
    "Ѐ-ӿ"     # Cyrillic (Russian / Ukrainian / etc.)
    "Ԁ-ԯ"     # Cyrillic Supplement
    "Ͱ-Ͽ"     # Greek
    "ऀ-ॿ"     # Devanagari (Hindi / Sanskrit)
    "ঀ-৿"     # Bengali
    "਀-੿"     # Gurmukhi (Punjabi)
    "઀-૿"     # Gujarati
    "଀-୿"     # Oriya
    "஀-௿"     # Tamil
    "ఀ-౿"     # Telugu
    "ಀ-೿"     # Kannada
    "ഀ-ൿ"     # Malayalam
    "඀-෿"     # Sinhala
    "฀-๿"     # Thai
    "຀-໿"     # Lao
    "က-႟"     # Myanmar (Burmese)
    "Ⴀ-ჿ"     # Georgian
    "ሀ-፿"     # Ethiopic (Amharic)
    "ក-៿"     # Khmer (Cambodian)
    # Vietnamese-only tone-stacked vowels + đ (Latin script but uniquely
    # Vietnamese — never appears in English loanwords).
    "đĐạằẳẵặấầẩẫậẹềểễệịọồổỗộờởỡợụừửữựỳỵỷỹ"
    "]"
)


def contains_non_english_script(text: str) -> bool:
    """Return True if `text` contains characters from any script not
    used to write English (CJK / Arabic / Cyrillic / Greek / Devanagari /
    Thai / Korean / etc.) OR Vietnamese-only tone marks.

    Used by English-only STT profiles (agent-roleplay's LEARNING +
    ROLEPLAY profiles, which serve Tab 3 LearnPath + RolePlay bottom-bar)
    to drop turns where the global learner accidentally spoke their
    native language. The user opted into English practice, so we
    silently discard the turn rather than feed it to an English-only LLM.

    Won't false-positive on common English loanwords with Latin-1
    accents (`café`, `naïve`, `jalapeño`, `fiancée`).
    """
    if not text:
        return False
    return bool(_NON_ENGLISH_SCRIPT_RE.search(text))
