"""Azure Pronunciation Assessment wrapper.

- accepts wav bytes
- returns AzureScores (pron/fluency/prosody/accuracy/completeness)
- caller composes the FE-visible 5-score event using `events.emit_evaluation_result`
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import azure.cognitiveservices.speech as speechsdk

log = logging.getLogger("agent.pronunciation")


@dataclass
class AzureScores:
    pron_score: int
    accuracy_score: int
    fluency_score: int
    completeness_score: int
    prosody_score: int
    recognized_text: str
    raw: dict[str, Any]


def assess_pronunciation(
    wav_bytes: bytes,
    reference_text: str,
    *,
    speech_key: str,
    speech_region: str,
    enable_prosody: bool = True,
) -> AzureScores | None:
    """Run Azure pronunciation assessment. Returns None on failure."""
    try:
        speech_config = speechsdk.SpeechConfig(
            subscription=speech_key,
            region=speech_region,
        )
        speech_config.speech_recognition_language = "en-US"

        push_stream = speechsdk.audio.PushAudioInputStream()
        audio_config = speechsdk.audio.AudioConfig(stream=push_stream)

        # Push wav bytes (assume 16khz mono PCM after header strip — Azure handles wav)
        push_stream.write(wav_bytes)
        push_stream.close()

        recognizer = speechsdk.SpeechRecognizer(
            speech_config=speech_config,
            audio_config=audio_config,
        )

        pron_config = speechsdk.PronunciationAssessmentConfig(
            reference_text=reference_text,
            grading_system=speechsdk.PronunciationAssessmentGradingSystem.HundredMark,
            granularity=speechsdk.PronunciationAssessmentGranularity.Phoneme,
            enable_miscue=True,
        )
        if enable_prosody:
            pron_config.enable_prosody_assessment()

        pron_config.apply_to(recognizer)
        result = recognizer.recognize_once_async().get()

        if result.reason != speechsdk.ResultReason.RecognizedSpeech:
            log.warning("Azure did not recognize speech: %s", result.reason)
            return None

        raw_json_str = result.properties.get(
            speechsdk.PropertyId.SpeechServiceResponse_JsonResult
        ) or "{}"
        raw = json.loads(raw_json_str)

        pa = speechsdk.PronunciationAssessmentResult(result)
        return AzureScores(
            pron_score=int(round(pa.pronunciation_score)),
            accuracy_score=int(round(pa.accuracy_score)),
            fluency_score=int(round(pa.fluency_score)),
            completeness_score=int(round(pa.completeness_score)),
            prosody_score=int(round(getattr(pa, "prosody_score", 0) or 0)),
            recognized_text=result.text or "",
            raw=raw,
        )
    except Exception as e:  # noqa: BLE001
        log.exception("Azure pronunciation failed: %s", e)
        return None


# ── English-utterance heuristic ─────────────────────────────────────────────
# Ported VERBATIM from linaoi-demo. Used when STT does not report a language
# code — rejects Vietnamese / Spanish / CJK / Cyrillic / Arabic before we
# send the audio off to Azure (which charges per call).

def is_english_utterance(text: str, extra_english_words=None) -> bool:
    """Generic check: is `text` English? Used only when STT did NOT return a language code
    (most STTs do return one, so this is a backup).

    Strategy — safe for global users (Vietnamese, Spanish, Chinese, Korean, Arabic, etc.):
      1. Reject any text containing non-ASCII letters (catches all diacritic / ideographic
         scripts: Vietnamese ố, Spanish é, French ç, German ü, CJK 漢, Arabic ا, Cyrillic а...).
      2. Require at least one recognizable English word from a curated set, OR a lesson-specific
         English vocabulary word (passed via `extra_english_words`). This filters out
         romanized non-English (e.g. Vietnamese "toi hoc", pinyin "wo shi", romaji "konnichiwa").
      3. Empty / very short text → reject.
    """
    if not text:
        return False
    cleaned = text.strip()
    if len(cleaned) < 2:
        return False

    # Any non-ASCII letter ANYWHERE → not English (diacritics + non-Latin scripts)
    for c in cleaned:
        if c.isalpha() and ord(c) >= 128:
            return False

    ENGLISH_HINT_WORDS = {
        # Articles / determiners
        "the", "a", "an", "this", "that", "these", "those",
        # Pronouns
        "i", "you", "he", "she", "it", "we", "they", "me", "us", "him", "them",
        "my", "your", "his", "her", "its", "our", "their",
        # to-be / aux verbs
        "is", "are", "am", "was", "were", "be", "been", "being",
        "have", "has", "had", "having", "do", "does", "did", "doing", "done",
        "will", "would", "shall", "should", "can", "could", "may", "might", "must",
        # Prepositions / conjunctions
        "to", "of", "in", "on", "at", "for", "with", "by", "from", "into", "about",
        "and", "or", "but", "not", "no", "yes",
        # Question words
        "what", "where", "when", "who", "whom", "how", "why", "which",
        # Greetings & polite
        "hello", "hi", "hey", "bye", "goodbye", "thanks", "thank", "please", "sorry",
        "okay", "ok", "alright", "welcome",
        # Numbers (commonly practiced)
        "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
        # Common A1/A2 verbs
        "go", "come", "make", "take", "give", "get", "know", "see", "say", "tell",
        "think", "look", "want", "need", "like", "love", "live", "work", "study",
        "speak", "read", "write", "eat", "drink", "sleep", "play", "watch", "listen",
        "meet", "help", "use", "try", "find", "feel", "open", "close",
        # Adjectives commonly used
        "good", "bad", "nice", "great", "old", "new", "young", "happy", "sad",
        "big", "small", "tall", "short", "hot", "cold", "easy", "hard",
        # Common nouns
        "name", "year", "day", "time", "people", "person", "man", "woman", "boy", "girl",
        "friend", "family", "father", "mother", "brother", "sister", "student", "teacher",
        "home", "house", "school", "work", "city", "country", "language", "english",
    }
    candidate = (extra_english_words or set()) | ENGLISH_HINT_WORDS
    words = [w.strip(".,!?;:\"'()[]") for w in cleaned.lower().split()]
    if not any(w in candidate for w in words):
        return False

    return True
