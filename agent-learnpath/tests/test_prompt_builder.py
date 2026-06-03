"""Bug-2 regression: teaching-step content + transition rules in system prompt.

If any of these tests fail, the LLM has lost a step in the 6-step flow or a
transition rule (golden rule, end-lesson rule, etc.) — same class of bug that
caused "AI chưa nói tổng kết đã hiện màn tổng kết" and lost-step issues.
"""

from __future__ import annotations

from prompt_builder import build_system_prompt


def _prompt_for(lesson: dict, **kw) -> str:
    return build_system_prompt(lesson, native_language="vi", **kw)


def test_prompt_lists_all_six_steps_in_order(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    expected_step_headers = [
        "Step 1: lesson_intro",
        "Step 2: warmup",
        "Step 3: vocab_loop",
        "Step 4: grammar",
        "Step 5: fill_blank",
        "Step 6: summary",
    ]
    last_idx = -1
    for header in expected_step_headers:
        idx = p.find(header)
        assert idx > 0, f"Missing step header in prompt: {header!r}"
        assert idx > last_idx, (
            f"Step header {header!r} appears OUT OF ORDER in prompt"
        )
        last_idx = idx


def test_prompt_has_eight_transition_rules(sample_lesson_dict):
    """Each numbered transition rule (intro→warmup ... summary→end) must
    exist exactly once and in order."""
    p = _prompt_for(sample_lesson_dict)
    required = [
        "intro → warmup",
        "warmup → vocab_loop",
        "vocab item N → vocab item N+1",
        "vocab_loop → grammar",
        "grammar → fill_blank",
        "fill_blank N → fill_blank N+1",
        "fill_blank → summary",
        "summary → end",
    ]
    last = -1
    for r in required:
        i = p.find(r)
        assert i > 0, f"Missing transition rule: {r!r}"
        assert i > last, f"Transition out of order: {r!r}"
        last = i


def test_prompt_enforces_golden_rule_tool_before_speech(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    assert "Call `advance_to_next_step` BEFORE speaking" in p, (
        "Lost the golden rule that the advance tool must come BEFORE next-step speech"
    )


def test_prompt_enforces_record_attempt_before_advance(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    # The CRITICAL section that ensures the Result screen has non-zero scores.
    assert "RECORD EVERY ATTEMPT (CRITICAL)" in p
    assert "evaluate → call `record_attempt(...)` → then call `advance_to_next_step()`" in p


def test_prompt_enforces_end_lesson_after_summary(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    # The rule that prevents the "AI says summary then waits forever" bug.
    assert "summary → end" in p
    assert "MUST IMMEDIATELY call the `end_lesson` tool" in p
    assert "DO NOT wait for the learner" in p
    assert "DO NOT ask any question" in p


def test_prompt_vocab_block_contains_all_words(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    for v in sample_lesson_dict["vocab"]:
        assert v["word"] in p, f"Vocab word missing from prompt: {v['word']}"


def test_prompt_grammar_point_and_example_present(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    assert sample_lesson_dict["grammar"]["point"] in p
    assert sample_lesson_dict["grammar"]["example"] in p


def test_prompt_fill_blanks_all_listed(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    for fb in sample_lesson_dict["fill_blanks"]:
        assert fb["text"] in p


def test_prompt_native_language_appears_in_teaching_rules(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict, learner_name="Bach")
    # responseLanguage feature (2026-06-03): with no separate tutor language,
    # response_language defaults to native_language ("vi"), so the tutor still
    # teaches in vi. If this regresses, AI will start teaching in English.
    assert "tutor/teaching language is: vi" in p
    assert "translation language is: vi" in p
    assert "Address them by name occasionally" in p
    assert "Bach" in p


def test_prompt_resume_block_appears_when_resuming(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict, resume_from_step="vocab_loop")
    assert "RESUMING SESSION" in p
    assert "DO NOT greet them as if it's a brand new lesson" in p
    assert "vocabulary loop" in p


def test_prompt_no_resume_block_when_fresh(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    assert "RESUMING SESSION" not in p


def test_prompt_forbids_speaking_next_step_without_advance(sample_lesson_dict):
    p = _prompt_for(sample_lesson_dict)
    assert "Forbidden" in p
    assert "Speaking the next step's content without calling `advance_to_next_step` first" in p


def test_prompt_message_formatting_rule(sample_lesson_dict):
    """The blank-line separator rule is what produces 2-bubble messages on iOS.
    If lost, every reply becomes one huge bubble."""
    p = _prompt_for(sample_lesson_dict)
    assert "RULE 1: Separate bubbles via blank line" in p
    assert "**word**" in p
    assert "*word*" in p
