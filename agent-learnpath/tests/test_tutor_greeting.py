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
    # The fresh-greeting instruction + the English say() fallback must use the
    # tutor_name variable, NOT a baked-in "LINA".
    assert "introduce yourself as {tutor_name}" in agent_main_source
    assert "I'm {tutor_name}." in agent_main_source  # English say() fallback
    # And the old hardcoded greeting phrasings must be gone.
    assert "introduce yourself as LINA" not in agent_main_source
    assert "I'm LINA." not in agent_main_source


# ── responseLanguage feature (2026-06-03): the TUTOR teaches/greets in ──────
# `response_language` ("Ngôn ngữ của gia sư"), sourced from
# profile.responseLanguage and DEFAULTING to native_language when unset.
# native_language is used ONLY to gloss vocab meaning. This supersedes the
# earlier fix that tied the greeting to Character.responseLanguage (a fixed
# catalog enum) — the wrong source.


def test_agent_resolves_response_language_from_user_block(agent_main_source):
    # response_language comes from the user block (profile.responseLanguage,
    # already resolved/defaulted by the backend), NOT from the tutor/Character.
    assert 'user_block.get("responseLanguage")' in agent_main_source
    assert "response_language" in agent_main_source
    # Falls back to the learner's native_language when no tutor language is set.
    assert "or native_language" in agent_main_source
    # The old Character-enum source + per-enum maps must be gone.
    assert 'tutor_block.get("responseLanguage")' not in agent_main_source
    assert "_RESPONSE_LANG_NAMES" not in agent_main_source


def test_greeting_uses_response_language_not_native(agent_main_source):
    # The kickoff prompt is written in ENGLISH (global learners) and instructs
    # the greeting in `response_language` (the tutor's teaching language),
    # NOT the learner's native_language.
    assert "in {response_language}" in agent_main_source
    # The old greeting_language variable must be gone.
    assert "{greeting_language}" not in agent_main_source


def test_resume_welcome_back_is_response_language(agent_main_source):
    # The resume branch (English-written) must instruct the welcome-back in
    # response_language so the tutor greets in its configured language.
    assert "welcome back" in agent_main_source.lower()
    assert "spoken in {response_language}" in agent_main_source
    # The old per-enum verbatim welcome-back phrase variable must be gone.
    assert "{welcome_back_phrase}" not in agent_main_source


def test_say_fallback_is_english_with_tutor_name(agent_main_source):
    # The static say() fallback can't be localized to a free-form language
    # string, so it uses a neutral English greeting that preserves tutor_name.
    assert "I'm {tutor_name}." in agent_main_source
    # The old per-enum fallback map + the VN default must be gone.
    assert "_fallback_by_lang" not in agent_main_source
    assert "Mình là {tutor_name}," not in agent_main_source


def test_build_system_prompt_call_passes_response_language(agent_main_source):
    # Live-language switch (Bug 2026-06-05): the build_system_prompt call now
    # lives inside the `_build_instructions(resp_lang)` helper so the poller can
    # rebuild the prompt with a NEW language. The call must forward the helper's
    # `resp_lang` parameter as response_language (NOT a baked-in literal), and
    # the helper must be seeded once from the connect-time `response_language`.
    tree = ast.parse(agent_main_source)
    found = False
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "build_system_prompt":
            kwargs = {kw.arg: kw.value for kw in node.keywords}
            assert "response_language" in kwargs, (
                "build_system_prompt must pass response_language"
            )
            val = kwargs["response_language"]
            # The argument is the mutable helper parameter (`resp_lang`) so the
            # poller can swap the language live — it must NOT be a literal.
            assert isinstance(val, ast.Name), (
                "response_language arg must be a variable, not a literal"
            )
            assert val.id in ("response_language", "resp_lang"), (
                f"unexpected response_language arg: {val.id!r}"
            )
            found = True
    assert found, "build_system_prompt(...) call not found in agent_main.py"
    # The helper must be initialized from the connect-time response_language.
    assert "_build_instructions(response_language)" in agent_main_source, (
        "the initial instructions must be seeded from the connect-time "
        "response_language via _build_instructions(response_language)"
    )


# ── Behavioral: the prompt builder honors the two-language model ────────────


def test_prompt_teaches_in_response_language(sample_lesson_dict):
    # When a separate tutor language is set, teaching/greeting uses it while
    # vocab meaning is glossed in native_language.
    prompt = build_system_prompt(
        sample_lesson_dict,
        "English",  # native_language (translation language)
        response_language="Vietnamese (Tiếng Việt)",
    )
    assert "Your tutor/teaching language is: Vietnamese (Tiếng Việt)." in prompt
    assert "Greet the learner warmly in Vietnamese (Tiếng Việt)." in prompt


def test_prompt_response_language_defaults_to_native(sample_lesson_dict):
    # When no separate tutor language is set, response_language == native_language
    # (old profiles keep working).
    prompt = build_system_prompt(sample_lesson_dict, "vi")
    assert "Your tutor/teaching language is: vi." in prompt
    assert "Greet the learner warmly in vi." in prompt
