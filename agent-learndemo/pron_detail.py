"""Extract the single weakest word + phoneme from an Azure Pronunciation
Assessment raw result, so the Demo tutor can correct the ONE sound the learner
actually mispronounced (instead of only seeing aggregate scores).

Pure / dependency-free (no azure / livekit) so it is unit-testable in isolation.
Mirrors the backend Speak feature's `buildMinimalPronunciation` intent: pick the
worst-scoring problematic word, then its worst-scoring phoneme.

Azure (Phoneme granularity) raw shape:
    {"NBest": [{"Words": [
        {"Word": "please",
         "PronunciationAssessment": {"AccuracyScore": 62, "ErrorType": "None"},
         "Phonemes": [{"Phoneme": "l",
                       "PronunciationAssessment": {"AccuracyScore": 45}}, ...]},
        ...]}]}
Some SDK serialisations put AccuracyScore/ErrorType flat on the node instead of
under "PronunciationAssessment"; we read both shapes.
"""

from __future__ import annotations

from typing import Any


def _accuracy(node: Any) -> float | None:
    if not isinstance(node, dict):
        return None
    pa = node.get("PronunciationAssessment")
    if isinstance(pa, dict) and isinstance(pa.get("AccuracyScore"), (int, float)):
        return float(pa["AccuracyScore"])
    if isinstance(node.get("AccuracyScore"), (int, float)):
        return float(node["AccuracyScore"])
    return None


def _error_type(node: Any) -> str:
    if not isinstance(node, dict):
        return ""
    pa = node.get("PronunciationAssessment")
    if isinstance(pa, dict) and pa.get("ErrorType"):
        return str(pa["ErrorType"])
    return str(node.get("ErrorType") or "")


def extract_weakest(raw: Any, accuracy_threshold: float = 80.0) -> dict | None:
    """Return {word, word_score, phoneme, phoneme_score} for the worst
    problematic word (accuracy < threshold OR ErrorType != 'None'), or None when
    nothing is problematic / the raw shape is unusable. Scores are ints or None."""
    try:
        nbest = (raw or {}).get("NBest") if isinstance(raw, dict) else None
        if not nbest or not isinstance(nbest, list):
            return None
        words = nbest[0].get("Words") if isinstance(nbest[0], dict) else None
        if not words or not isinstance(words, list):
            return None

        worst_word: dict | None = None
        worst_word_acc = 101.0
        for w in words:
            if not isinstance(w, dict) or not w.get("Word"):
                continue
            acc = _accuracy(w)
            err = _error_type(w)
            score = acc if acc is not None else 100.0
            problematic = score < accuracy_threshold or (err and err != "None")
            if problematic and score < worst_word_acc:
                worst_word_acc = score
                worst_word = w

        if worst_word is None:
            return None

        worst_ph: str | None = None
        worst_ph_acc = 101.0
        for ph in worst_word.get("Phonemes") or []:
            if not isinstance(ph, dict):
                continue
            pacc = _accuracy(ph)
            if pacc is not None and pacc < worst_ph_acc:
                worst_ph_acc = pacc
                worst_ph = ph.get("Phoneme")

        return {
            "word": worst_word.get("Word"),
            "word_score": int(round(worst_word_acc)) if worst_word_acc <= 100 else None,
            "phoneme": worst_ph,
            "phoneme_score": int(round(worst_ph_acc)) if worst_ph_acc <= 100 else None,
        }
    except Exception:
        return None
