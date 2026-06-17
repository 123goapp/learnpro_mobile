"""Unit tests for demo_content.content_matches (Bug 2026-06-17 #2).

A high pronunciation score on the WRONG words must NOT count as correct — the
real repro was STT "Gwe izer in ciq" scoring 88/100 while the target phrase was
"Where is the check-in counter, please?".
"""
from __future__ import annotations

from demo_content import content_matches


def test_correct_words_match_despite_minor_stt_noise():
    assert content_matches(
        "Where is the check-in counter please?",
        "Where is the check-in counter, please?",
    )


def test_wrong_words_do_not_match_even_if_clear():
    # the exact production repro — garbage STT that scored 88/100
    assert not content_matches("Gwe izer in ciq.", "Where is the check-in counter, please?")


def test_lenient_on_small_paraphrase():
    # learners drop/contract words — overlap keeps it a match
    assert content_matches("where's the check-in counter", "Where is the check-in counter, please?")


def test_empty_target_passes_and_empty_recognized_fails():
    assert content_matches("", "")  # nothing to check
    assert content_matches("anything", "")  # no target → can't be wrong
    assert not content_matches("", "Where is the check-in counter, please?")


def test_completely_different_phrase_fails():
    assert not content_matches("I like pizza very much", "Where is the check-in counter, please?")
