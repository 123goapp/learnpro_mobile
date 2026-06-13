"""Unit tests for per-word / worst-phoneme extraction (2026-06-12).

So the Demo tutor can correct the ONE sound the learner mispronounced, the
telemetry note now includes the weakest word + its worst phoneme pulled from the
Azure (Phoneme-granularity) raw result. Pure helper — no azure/livekit deps.
"""

from __future__ import annotations

from pron_detail import extract_weakest


def _raw(words):
    return {"NBest": [{"Words": words}]}


def test_picks_worst_word_and_worst_phoneme_nested_shape():
    raw = _raw([
        {"Word": "nice", "PronunciationAssessment": {"AccuracyScore": 95, "ErrorType": "None"},
         "Phonemes": [{"Phoneme": "n", "PronunciationAssessment": {"AccuracyScore": 96}}]},
        {"Word": "please", "PronunciationAssessment": {"AccuracyScore": 62, "ErrorType": "None"},
         "Phonemes": [
             {"Phoneme": "p", "PronunciationAssessment": {"AccuracyScore": 90}},
             {"Phoneme": "l", "PronunciationAssessment": {"AccuracyScore": 45}},
             {"Phoneme": "iy", "PronunciationAssessment": {"AccuracyScore": 80}},
         ]},
    ])
    w = extract_weakest(raw)
    assert w is not None
    assert w["word"] == "please"
    assert w["word_score"] == 62
    assert w["phoneme"] == "l"
    assert w["phoneme_score"] == 45


def test_flat_accuracy_shape_supported():
    raw = _raw([
        {"Word": "go", "AccuracyScore": 55, "ErrorType": "None",
         "Phonemes": [{"Phoneme": "g", "AccuracyScore": 50}, {"Phoneme": "ow", "AccuracyScore": 88}]},
    ])
    w = extract_weakest(raw)
    assert w["word"] == "go" and w["phoneme"] == "g" and w["phoneme_score"] == 50


def test_error_type_flags_word_even_if_score_ok():
    # An omitted/mispronounced word with ErrorType != None must be flagged.
    raw = _raw([
        {"Word": "the", "PronunciationAssessment": {"AccuracyScore": 100, "ErrorType": "Omission"},
         "Phonemes": []},
    ])
    w = extract_weakest(raw)
    assert w is not None and w["word"] == "the"


def test_all_good_returns_none():
    raw = _raw([
        {"Word": "hello", "PronunciationAssessment": {"AccuracyScore": 98, "ErrorType": "None"},
         "Phonemes": [{"Phoneme": "h", "PronunciationAssessment": {"AccuracyScore": 97}}]},
    ])
    assert extract_weakest(raw) is None


def test_garbage_raw_returns_none():
    assert extract_weakest(None) is None
    assert extract_weakest({}) is None
    assert extract_weakest({"NBest": []}) is None
    assert extract_weakest("nope") is None
