"""Regression — LearnPath Learning-screen greeting must use the SELECTED
tutor's name, not the hardcoded default "LINA" (bug 2026-06-03).

User flow: the user CHANGES the tutor (Character) then enters the Learning
screen. EXPECTED the AI greets with the selected tutor's name. ACTUAL it
still said "LINA". Root cause: `agent_main.py` hardcoded `tutor_name="LINA"`
into `build_system_prompt` AND into the two kickoff greeting strings, while
the backend never sent the selected tutor in the learning context.

These tests lock:
  (1) the agent reads the tutor name from the learning context (`tutor.name`)
      and only falls back to "LINA" when absent, and
  (2) the kickoff greeting + system prompt interpolate the `tutor_name`
      variable rather than a literal "LINA".

`build_system_prompt` is importable without the heavy livekit stack, so we
also assert the rendered prompt actually carries the chosen name.
"""

from __future__ import annotations

import ast

from prompt_builder import build_system_prompt


# ── Behavioral: the prompt builder honors a custom tutor name ──────────────


def test_system_prompt_uses_selected_tutor_name(sample_lesson_dict):
    prompt = build_system_prompt(
        sample_lesson_dict,
        "vi",
        tutor_name="Nova",
        tutor_personality="cheerful, patient",
    )
    assert "You are Nova," in prompt
    assert "cheerful, patient" in prompt
    # The default name must NOT leak in when a tutor was chosen.
    assert "You are LINA," not in prompt


def test_system_prompt_defaults_to_lina_when_no_tutor(sample_lesson_dict):
    # No tutor_name passed → demo default preserved (old sessions still work).
    prompt = build_system_prompt(sample_lesson_dict, "vi")
    assert "You are LINA," in prompt


# ── Static: agent_main wires the tutor name through, no hardcode ───────────


def test_agent_reads_tutor_name_from_context(agent_main_source):
    # The selected tutor arrives in the learning context as `tutor`.
    assert 'lesson_ctx.get("tutor")' in agent_main_source
    # Name resolved with a "LINA" fallback (default only when absent).
    assert 'tutor_block.get("name")' in agent_main_source
    assert '"LINA"' in agent_main_source  # fallback default kept


def test_system_prompt_call_passes_tutor_variable_not_literal(agent_main_source):
    tree = ast.parse(agent_main_source)
    # Find the build_system_prompt call inside entrypoint.
    found = False
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "build_system_prompt":
            kwargs = {kw.arg: kw.value for kw in node.keywords}
            assert "tutor_name" in kwargs, "build_system_prompt must pass tutor_name"
            val = kwargs["tutor_name"]
            # Must be the resolved variable, not a string literal "LINA".
            assert isinstance(val, ast.Name), (
                "tutor_name must be a variable (resolved from context), "
                "not a hardcoded literal"
            )
            assert val.id == "tutor_name"
            found = True
    assert found, "build_system_prompt(...) call not found in agent_main.py"


def test_kickoff_greeting_interpolates_tutor_name(agent_main_source):
    # The fresh-greeting instruction + say() fallback must use the
    # tutor_name variable, NOT a baked-in "giới thiệu tên LINA".
    assert "giới thiệu tên {tutor_name}" in agent_main_source
    assert "Mình là {tutor_name}," in agent_main_source
    # And the old hardcoded greeting phrasings must be gone.
    assert "giới thiệu tên LINA" not in agent_main_source
    assert "Mình là LINA," not in agent_main_source


# ── Task 2 (2026-06-03): greeting language follows the tutor's ──────────────
# configured responseLanguage, NOT the learner's native_language.
#
# Bug: in the Learning (LearnPath) screen, resuming an in-progress lesson the
# AI greeted in Vietnamese even though the user had set the tutor's language
# to English. Root cause: the kickoff greeting was always instructed in
# `native_language` and the resume branch hardcoded "Chào mừng quay lại!".


def test_agent_resolves_tutor_response_language(agent_main_source):
    # The tutor's responseLanguage (Character.responseLanguage) is read and
    # mapped to a human-readable greeting language with a native_language
    # fallback when no tutor / no responseLanguage is present.
    assert 'tutor_block.get("responseLanguage")' in agent_main_source
    assert "greeting_language" in agent_main_source
    # The map must cover the enum's English value (the case users switch to).
    assert '"EN"' in agent_main_source
    # Fallback to the learner's native_language when there is no tutor lang.
    assert ".get(_tutor_resp_lang, native_language)" in agent_main_source


def test_greeting_uses_tutor_language_not_native(agent_main_source):
    # Both kickoff branches must instruct the greeting in `greeting_language`,
    # NOT the learner's native_language.
    assert "bằng {greeting_language}" in agent_main_source
    # The old "greet in native_language" instruction must be gone from the
    # kickoff branches (native_language stays only as the fallback value).
    assert "bằng {native_language}" not in agent_main_source


def test_resume_welcome_back_is_language_aware(agent_main_source):
    # The resume branch must emit the localized welcome-back phrase variable,
    # while STILL keeping the Vietnamese default literal (regression lock
    # `test_resume_kickoff_mandates_welcome_back_phrase` depends on it).
    assert "{welcome_back_phrase}" in agent_main_source
    # Vietnamese default preserved as the map fallback.
    assert '"Chào mừng quay lại!"' in agent_main_source
    # English welcome-back available for an English tutor.
    assert '"Welcome back!"' in agent_main_source


def test_say_fallback_localizes_english(agent_main_source):
    # The spoken say() fallback honors EN too, while keeping the Vietnamese
    # branch (and its "Mình là {tutor_name}," literal) for the default path.
    assert 'if _tutor_resp_lang == "EN":' in agent_main_source
    assert "I'm {tutor_name}." in agent_main_source
    assert "Mình là {tutor_name}," in agent_main_source
