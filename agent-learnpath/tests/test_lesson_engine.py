"""Bug-2 regression: 6-step state machine.

Catches the lesson-engine bugs where the state advanced incorrectly
(skipped steps, percent calculation wrong) — which surfaces to iOS as
wrong progress-bar position or stuck steps.
"""

from __future__ import annotations

import pytest

from lesson_engine import LessonState, StepType, STEP_ORDER, SCOREABLE_STEP_TYPES


def _new_state(vocab=5, blanks=3) -> LessonState:
    return LessonState(lesson_id=1, total_vocab=vocab, total_fill_blanks=blanks)


def test_initial_state_is_lesson_intro():
    s = _new_state()
    assert s.current_step == StepType.LESSON_INTRO
    assert s.completed_step_count == 0
    assert not s.is_finished


def test_step_order_has_exactly_six_steps():
    assert STEP_ORDER == [
        StepType.LESSON_INTRO,
        StepType.WARMUP,
        StepType.VOCAB_LOOP,
        StepType.GRAMMAR,
        StepType.FILL_BLANK,
        StepType.SUMMARY,
    ]


def test_scoreable_step_types_match_backend_enum():
    # Backend's evaluation_histories pipeline + iOS Result screen only
    # accept these stepType strings. Renaming any of them will break the
    # Result screen's grammar%/vocabulary% calculation.
    assert SCOREABLE_STEP_TYPES == {"vocabulary", "grammar", "blank"}


def test_advance_step_progresses_through_all_six():
    s = _new_state()
    # intro → warmup
    s.advance_step()
    assert s.current_step == StepType.WARMUP

    # warmup → vocab_loop
    s.advance_step()
    assert s.current_step == StepType.VOCAB_LOOP

    # vocab #0 → vocab #1 ... #4 (still in VOCAB_LOOP)
    for i in range(s.total_vocab - 1):
        s.advance_step()
        assert s.current_step == StepType.VOCAB_LOOP
        assert s.current_vocab_index == i + 1

    # last vocab → grammar
    s.advance_step()
    assert s.current_step == StepType.GRAMMAR

    # grammar → fill_blank
    s.advance_step()
    assert s.current_step == StepType.FILL_BLANK

    # fill_blank #0 → #1 ... #(total-1)
    for i in range(s.total_fill_blanks - 1):
        s.advance_step()
        assert s.current_step == StepType.FILL_BLANK
        assert s.current_fill_blank_index == i + 1

    # last fill_blank → summary
    s.advance_step()
    assert s.current_step == StepType.SUMMARY
    assert not s.is_finished

    # summary → finished
    label = s.advance_step()
    assert label == "finished"
    assert s.is_finished


def test_percent_increases_monotonically_to_100():
    s = _new_state()
    last = -1.0
    seen_percents = [s.percent]
    for _ in range(20):
        s.advance_step()
        assert s.percent >= last - 0.01, (
            f"percent regressed: {s.percent} after {last}"
        )
        last = s.percent
        seen_percents.append(s.percent)
        if s.is_finished:
            break
    assert s.percent == pytest.approx(100.0, abs=0.5), (
        f"percent never reached 100: trail={seen_percents}"
    )


def test_completed_step_count_matches_total_at_finish():
    s = _new_state()
    while not s.is_finished:
        s.advance_step()
    assert s.completed_step_count == s.total_step_count


def test_total_step_count_includes_subitems():
    s = _new_state(vocab=5, blanks=3)
    # 1 intro + 1 warmup + 5 vocab + 1 grammar + 3 blank + 1 summary = 12
    assert s.total_step_count == 12


def test_production_step_type_mapping():
    # The string emitted to lesson.progress.stepType — iOS uses this to
    # decide which UI to render and the Result screen uses it to bucket
    # scores.
    s = _new_state()
    assert s.production_step_type == "greeting"  # intro
    s.advance_step()
    assert s.production_step_type == "greeting"  # warmup also greeting
    s.advance_step()
    assert s.production_step_type == "vocabulary"
    while s.current_step == StepType.VOCAB_LOOP:
        s.advance_step()
    assert s.production_step_type == "grammar"
    s.advance_step()
    assert s.production_step_type == "blank"
    while s.current_step == StepType.FILL_BLANK:
        s.advance_step()
    assert s.production_step_type == "conversation"  # summary


def test_skip_advances_and_logs():
    s = _new_state()
    s.advance_step()
    s.advance_step()
    assert s.current_step == StepType.VOCAB_LOOP
    s.skip_current()
    assert s.current_vocab_index == 1
    assert any("vocab_loop:0" in k for k in s.skipped_steps)


def test_round_trip_serialization_preserves_state():
    s = _new_state()
    for _ in range(5):
        s.advance_step()
    s.attempt_log["vocab"].append({"correct": True, "first_attempt": True})
    d = s.to_dict()
    restored = LessonState.from_dict(d)
    assert restored.current_step == s.current_step
    assert restored.current_vocab_index == s.current_vocab_index
    assert restored.current_fill_blank_index == s.current_fill_blank_index
    assert restored.total_vocab == s.total_vocab
    assert restored.total_fill_blanks == s.total_fill_blanks
    assert restored.attempt_log == s.attempt_log
    assert restored.is_finished == s.is_finished
