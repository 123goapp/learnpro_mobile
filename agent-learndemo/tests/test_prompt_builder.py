"""Regression: the Demo Learning 5-step prompt + variable injection.

If any of these fail, Nova has lost a step in the 5-step trial flow, a
teaching variable stopped being injected, or the silent-tool / end-of-demo
rule regressed — the same class of issue that broke LearnPath summaries.
"""

from __future__ import annotations

from prompt_builder import build_system_prompt


def _prompt_for(demo: dict, **kw) -> str:
    return build_system_prompt(demo, native_language="vi", **kw)


def test_prompt_lists_all_five_steps_in_order(sample_demo):
    p = _prompt_for(sample_demo)
    expected = [
        "STEP 1 — HOOK & Situation",
        "STEP 2 — TEACH THE PHRASE + Pronunciation",
        "STEP 3 — PRONUNCIATION PRACTICE",
        "STEP 4 — REAL-LIFE ROLEPLAY",
        "STEP 5 — EXPANSION & WRAP-UP",
    ]
    last = -1
    for header in expected:
        idx = p.find(header)
        assert idx > 0, f"Missing step header in prompt: {header!r}"
        assert idx > last, f"Step header {header!r} appears OUT OF ORDER"
        last = idx


def test_prompt_injects_all_teaching_variables(sample_demo):
    p = _prompt_for(sample_demo)
    for field in ("phrase", "meaning", "situation", "keywords",
                  "grammar", "expansion", "hook"):
        assert str(sample_demo[field]) in p, f"variable {field!r} not injected"


def test_prompt_step1_hides_phrase_and_asks_ready(sample_demo):
    p = _prompt_for(sample_demo)
    assert "Do NOT reveal the target phrase yet" in p
    assert "Ready to learn" in p


def test_prompt_step2_bolds_phrase(sample_demo):
    p = _prompt_for(sample_demo)
    # The phrase must be highlighted in bold per the doc.
    assert f"**{sample_demo['phrase']}**" in p


def test_prompt_step3_praise_first_correct_one_thing(sample_demo):
    p = _prompt_for(sample_demo)
    assert "praise first" in p
    assert "correct only ONE thing" in p


def test_prompt_step5_marks_trial_and_encourages_full_program(sample_demo):
    p = _prompt_for(sample_demo)
    assert "TRIAL learning session" in p
    assert "full LINAOI learning program" in p


def test_prompt_mandates_end_demo_tool_after_wrapup(sample_demo):
    """Equivalent to LearnPath's end_lesson rule — fire end_demo right after
    the wrap-up, no waiting, no extra question."""
    p = _prompt_for(sample_demo)
    assert "call the `end_demo` tool" in p
    assert "do" in p.lower() and "NOT wait for the learner" in p
    assert "TOOLS ARE SILENT" in p
    assert "end_demo(...)" in p  # the example of what NOT to print


def test_prompt_two_language_model_defaults_to_native(sample_demo):
    """No separate tutor language → response_language defaults to native_language."""
    p = _prompt_for(sample_demo, learner_name="Bach")
    assert "tutor/teaching language is: vi" in p
    assert "translation language is: vi" in p
    assert "Bach" in p


def test_prompt_respects_explicit_response_language(sample_demo):
    p = _prompt_for(sample_demo, response_language="Spanish")
    assert "tutor/teaching language is: Spanish" in p
    # native stays the translation language.
    assert "translation language is: vi" in p


def test_prompt_default_tutor_name_is_nova(sample_demo):
    p = _prompt_for(sample_demo)
    assert "You are Nova" in p


def test_prompt_uses_selected_tutor_name(sample_demo):
    p = _prompt_for(sample_demo, tutor_name="Daisy")
    assert "You are Daisy" in p


def test_prompt_has_no_learnpath_fsm_tools(sample_demo):
    """The demo has NO advance/record FSM — the LLM tracks steps via chat
    history. If these tool names leak in, the prompt was copied wrong."""
    p = _prompt_for(sample_demo)
    assert "advance_to_next_step" not in p
    assert "record_attempt" not in p
    assert "end_lesson" not in p


def test_prompt_step_numbers_not_announced_rule(sample_demo):
    p = _prompt_for(sample_demo)
    assert "do NOT announce step numbers" in p


def test_prompt_handles_missing_optional_fields():
    """Nullable demo fields (meaning/grammar/etc.) must not crash the builder."""
    minimal = {"phrase": "Hello!", "cefrLevel": "A1"}
    p = build_system_prompt(minimal, native_language="vi")
    assert "**Hello!**" in p
    assert "STEP 1 — HOOK & Situation" in p
