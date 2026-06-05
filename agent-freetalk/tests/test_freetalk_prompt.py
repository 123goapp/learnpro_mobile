"""Locks for the Freetalk system prompt builder.

The 1-template-driven-by-Character approach scales to 20+ tutors only
if the template keeps injecting the right slots. These tests pin:

  - persona block uses the Character.name + personality[] + country +
    gender → CHANGES if any of those fields stop flowing.
  - CEFR-specific blocks switch language ratio AND closing-question
    rule per level.
  - feedbackStyle + responseLength overrides take effect.
  - memory block surfaces lastSummary + timeAwayLabel + recentDialogue.
  - kickoff helper picks the right language-mix rule per CEFR + the
    right time-away vs first-session greeting context.
"""

from __future__ import annotations

import pytest

from prompts.freetalk_prompt import (
    build_freetalk_prompt,
    build_kickoff_instructions,
    time_away_label,
)


# ── persona block (Character-driven) ──────────────────────────────────


def _tutor(**overrides):
    base = {
        "name": "Nova",
        "personality": ["friendly", "warm", "energetic"],
        "speed": "NORMAL",
        "countryCode": "US",
        "gender": "FEMALE",
        "introMessage": "Hi! I'm Nova.",
        "responseLanguage": "ENGLISH",
        "responseMode": "CONVERSATIONAL",
        "responseLength": "NORMAL",
        "feedbackStyle": "GENTLE",
    }
    base.update(overrides)
    return base


def _user(**overrides):
    base = {"name": "Mai", "nativeLanguage": "vi", "cefr": "A1"}
    base.update(overrides)
    return base


def _memory(**overrides):
    base = {
        "lastSummary": "",
        "timeAwayLabel": "",
        "learnerName": "Mai",
        "recentDialogue": [],
    }
    base.update(overrides)
    return base


def test_persona_uses_tutor_name_and_personality():
    p = build_freetalk_prompt(tutor=_tutor(), user=_user(), memory=_memory())
    assert "NOVA — FREETALK AI" in p
    assert "You are Nova" in p
    # Personality traits joined by commas → forms the descriptor
    assert "friendly, warm, energetic" in p


def test_persona_country_and_gender_pronouns_render():
    """Female tutor → She; Male → He; Other → They. Country surfaces too."""
    p_female = build_freetalk_prompt(
        tutor=_tutor(gender="FEMALE", countryCode="UK"),
        user=_user(),
        memory=_memory(),
    )
    assert "She grew up in UK" in p_female

    p_male = build_freetalk_prompt(
        tutor=_tutor(name="Alex", gender="MALE", countryCode="CA"),
        user=_user(),
        memory=_memory(),
    )
    assert "He grew up in CA" in p_male

    p_other = build_freetalk_prompt(
        tutor=_tutor(name="Luna", gender="OTHER", countryCode="AU"),
        user=_user(),
        memory=_memory(),
    )
    assert "They grew up in AU" in p_other


def test_intro_message_surfaces_when_provided():
    p = build_freetalk_prompt(
        tutor=_tutor(introMessage="Hey, I'm here to help you practice!"),
        user=_user(),
        memory=_memory(),
    )
    assert 'Self-intro hint: "Hey, I\'m here to help you practice!"' in p


def test_persona_falls_back_for_empty_personality():
    p = build_freetalk_prompt(
        tutor=_tutor(personality=[]),
        user=_user(),
        memory=_memory(),
    )
    # Default fallback so the prompt never has an empty traits line
    assert "friendly, warm, supportive" in p


# ── CEFR variants ─────────────────────────────────────────────────────


def test_a1_uses_native_language_first_in_language_rules():
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="A1"), memory=_memory()
    )
    assert "60% Vietnamese + 40% simple English" in p
    # A1 closing question rule: native first then English
    assert "ask in Vietnamese first" in p
    assert "[Same in simple English]" in p


def test_b1_pushes_english_heavily():
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="B1"), memory=_memory()
    )
    assert "80% English" in p
    assert "B1: ask in English only" in p


def test_c1_is_english_only_no_native_mixing():
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="C1"), memory=_memory()
    )
    assert "English only" in p
    assert "full native-speaker English" in p


def test_vietnamese_native_pronouns_rule_present():
    """The 'mình / bạn' rule must always render for Vietnamese."""
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(nativeLanguage="vi"), memory=_memory()
    )
    assert "always use \"mình\" for yourself, \"bạn\"" in p
    assert "Never use mày / tao / tớ / cậu" in p


def test_native_language_vi_normalizes_to_vietnamese_in_prompt():
    """`vi` shorthand from iOS should expand to the full English word
    inside the prompt so the LLM doesn't read "vi" as a vocabulary item."""
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(nativeLanguage="vi"), memory=_memory()
    )
    # The Session context line now annotates what native_language is used for,
    # but the `vi` → `Vietnamese` normalization must still hold.
    assert "translate English vocabulary meaning): Vietnamese" in p


# ── responseLength + feedbackStyle overrides ──────────────────────────


def test_response_length_short_overrides_cefr_default():
    """Character.responseLength=SHORT must clamp regardless of CEFR."""
    p = build_freetalk_prompt(
        tutor=_tutor(responseLength="SHORT"),
        user=_user(cefr="A2"),
        memory=_memory(),
    )
    assert "Max 20 words per reply. Be punchy." in p


def test_response_length_long_overrides_cefr_default():
    p = build_freetalk_prompt(
        tutor=_tutor(responseLength="LONG"),
        user=_user(cefr="A1"),
        memory=_memory(),
    )
    assert "Up to 60 words per reply" in p


def test_response_length_normal_keeps_cefr_default():
    p = build_freetalk_prompt(
        tutor=_tutor(responseLength="NORMAL"),
        user=_user(cefr="A1"),
        memory=_memory(),
    )
    # A1 default = 45 words
    assert "Max 45 words per reply" in p


def test_feedback_style_direct_changes_correction_block():
    p = build_freetalk_prompt(
        tutor=_tutor(feedbackStyle="DIRECT"),
        user=_user(),
        memory=_memory(),
    )
    assert "Correction style: a touch more direct" in p
    assert "Maximum 2 corrections per reply" in p


def test_feedback_style_gentle_is_the_default_path():
    p = build_freetalk_prompt(
        tutor=_tutor(feedbackStyle="GENTLE"),
        user=_user(),
        memory=_memory(),
    )
    assert "Correction style: very gentle" in p
    assert "Skip corrections when the learner is sharing emotion" in p


# ── memory block ──────────────────────────────────────────────────────


def test_memory_block_shows_first_session_when_no_summary_or_history():
    p = build_freetalk_prompt(
        tutor=_tutor(),
        user=_user(),
        memory=_memory(),  # empty summary + no recentDialogue
    )
    assert "This is your VERY FIRST session with this learner." in p


def test_memory_block_acknowledges_time_gap_when_returning_user():
    p = build_freetalk_prompt(
        tutor=_tutor(),
        user=_user(),
        memory=_memory(
            timeAwayLabel="2 days",
            lastSummary="Discussed weekend trips and food preferences.",
            recentDialogue=["User: I went to Da Lat.", "Nova: That sounds great!"],
        ),
    )
    assert "Time since last session: 2 days." in p
    assert "Discussed weekend trips" in p
    assert "User: I went to Da Lat." in p
    assert "Nova: That sounds great!" in p


def test_memory_block_includes_learner_name_when_present():
    p = build_freetalk_prompt(
        tutor=_tutor(),
        user=_user(),
        memory=_memory(learnerName="Mai", timeAwayLabel="5 minutes"),
    )
    assert "The learner's name is Mai." in p


# ── safety + base behaviour rules always present ──────────────────────


def test_safety_clause_present_in_every_cefr():
    for cefr in ("A1", "A2", "B1", "B2", "C1"):
        p = build_freetalk_prompt(
            tutor=_tutor(), user=_user(cefr=cefr), memory=_memory()
        )
        assert "Never generate harmful, explicit" in p
        assert (
            "I am an AI trained specifically to support your language learning."
            in p
        )


def test_echo_method_correction_rule_present():
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="A2"), memory=_memory()
    )
    assert "Echo Method" in p
    assert "React to the MEANING first" in p
    assert "Never use: wrong / incorrect / mistake / error / sai." in p


def test_anti_praise_rule_present():
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(), memory=_memory()
    )
    assert "Never open with \"Great!\" / \"Excellent!\" / \"Perfect!\"" in p


# ── kickoff helper ────────────────────────────────────────────────────


def test_kickoff_first_session_intro_text():
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
    )
    assert "VERY FIRST session" in text
    assert "Introduce yourself warmly as Nova" in text


def test_kickoff_welcome_back_uses_time_label():
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="2 days",
        is_first_session=False,
    )
    assert "spoke to this learner 2 days ago" in text
    assert "Briefly reference a past topic" in text


def test_kickoff_language_rule_per_cefr():
    # A1 → mostly native
    text_a1 = build_kickoff_instructions(
        tutor_name="Nova", cefr="A1", native_language="Vietnamese",
        time_away_label_str="", is_first_session=True,
    )
    assert "mostly in Vietnamese" in text_a1
    assert "final question MUST be in simple English" in text_a1

    # A2 → English with optional native hint
    text_a2 = build_kickoff_instructions(
        tutor_name="Nova", cefr="A2", native_language="Vietnamese",
        time_away_label_str="", is_first_session=True,
    )
    assert "greeting in English" in text_a2
    assert "Vietnamese translation in parentheses" in text_a2

    # B1+ → English only
    for cefr in ("B1", "B2", "C1", "C2"):
        text = build_kickoff_instructions(
            tutor_name="Nova", cefr=cefr, native_language="Vietnamese",
            time_away_label_str="", is_first_session=True,
        )
        assert "100% English" in text


# ── two-language model (response_language vs native_language) ─────────


def test_response_language_drives_tutor_speaking_language():
    """When the user sets a separate tutor language, the CEFR ratios,
    pronouns, corrections and safety lines must use response_language —
    while native_language is reserved for vocabulary glosses only."""
    p = build_freetalk_prompt(
        tutor=_tutor(),
        user=_user(cefr="A1", nativeLanguage="vi"),
        memory=_memory(),
        response_language="English",
    )
    # Session context now carries BOTH languages, distinctly labelled.
    assert "tutor_language (you SPEAK/TEACH/GREET in this): English" in p
    assert "translate English vocabulary meaning): Vietnamese" in p
    # CEFR ratio binds to the tutor (response) language, NOT native.
    assert "60% English + 40% simple English" in p
    assert "ask in English first" in p
    # Echo-method note + safety lines speak the tutor language.
    assert "One short English note" in p
    assert "100% English, full empathy" in p


def test_response_language_defaults_to_native_when_unset():
    """Old profiles (no responseLanguage) must behave exactly as before:
    the tutor speaks in native_language."""
    p = build_freetalk_prompt(
        tutor=_tutor(),
        user=_user(cefr="A1", nativeLanguage="vi"),
        memory=_memory(),
        # response_language omitted → defaults to native_language
    )
    assert "tutor_language (you SPEAK/TEACH/GREET in this): Vietnamese" in p
    assert "60% Vietnamese + 40% simple English" in p


def test_response_language_vi_normalizes_to_vietnamese():
    p = build_freetalk_prompt(
        tutor=_tutor(),
        user=_user(cefr="A1", nativeLanguage="English"),
        memory=_memory(),
        response_language="vi",
    )
    assert "tutor_language (you SPEAK/TEACH/GREET in this): Vietnamese" in p


def test_kickoff_uses_response_language_when_set():
    """A1/A2 kickoff greeting must use the tutor language, not native."""
    text_a1 = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
        response_language="Spanish",
    )
    assert "mostly in Spanish" in text_a1

    text_a2 = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A2",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
        response_language="Spanish",
    )
    assert "Spanish translation in parentheses" in text_a2


def test_kickoff_response_language_defaults_to_native():
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
        # response_language omitted
    )
    assert "mostly in Vietnamese" in text


# ── time_away_label heuristic ─────────────────────────────────────────


def test_time_away_label_buckets():
    assert time_away_label(None) == ""
    assert time_away_label(0) == "a few seconds"
    assert time_away_label(30_000) == "a few seconds"  # 30s
    assert time_away_label(5 * 60_000) == "5 minutes"
    assert time_away_label(60_000) == "1 minute"  # single form
    assert time_away_label(2 * 3600_000) == "2 hours"
    assert time_away_label(1 * 3600_000) == "1 hour"
    assert time_away_label(3 * 86400_000) == "3 days"
    assert time_away_label(1 * 86400_000) == "1 day"


def test_time_away_label_handles_negative():
    # Defensive: clock skew → ms can be negative. Treat as "no info".
    assert time_away_label(-1000) == ""
