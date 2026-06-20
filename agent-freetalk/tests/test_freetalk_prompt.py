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
    build_topic_pool,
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
        "responseLength": "MEDIUM",
        "feedbackStyle": "BALANCED",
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
    # A1 closing question rule: native first then English (language-neutral format)
    assert "ask in Vietnamese first" in p
    assert "[same question in simple English]" in p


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


def test_response_length_medium_keeps_cefr_default():
    p = build_freetalk_prompt(
        tutor=_tutor(responseLength="MEDIUM"),
        user=_user(cefr="A1"),
        memory=_memory(),
    )
    # A1 default = 45 words
    assert "Max 45 words per reply" in p


def test_feedback_style_strict_changes_correction_block():
    """DB enum feedback_style_enum = SOFT / BALANCED / STRICT (2026-06-20)."""
    p = build_freetalk_prompt(
        tutor=_tutor(feedbackStyle="STRICT"),
        user=_user(),
        memory=_memory(),
    )
    assert "Correction style: more thorough" in p
    assert "Up to 2 corrections per reply" in p


def test_feedback_style_soft_is_very_gentle():
    p = build_freetalk_prompt(
        tutor=_tutor(feedbackStyle="SOFT"),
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
    assert "introduce yourself warmly as Nova" in text


def test_kickoff_first_session_greets_introduces_and_explains_role():
    # First-ever conversation: must greet + introduce self + explain the
    # Freetalk role (companion for relaxed free English conversation) before
    # opening a topic.
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
    )
    low = text.lower()
    assert "greet" in low
    assert "introduce yourself warmly as Nova" in text
    assert "freetalk companion" in low
    assert "role" in low
    # First message has more to say → a roomier word cap than later openers.
    assert "under 45 words" in text


def test_kickoff_returning_session_asks_for_fresh_topic():
    # Returning sessions must rotate topics, not reopen the most recent one.
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="2 days",
        is_first_session=False,
    )
    assert "FRESH topic" in text
    assert "do NOT reopen the same topic" in text
    # Later openers stay punchy.
    assert "under 30 words" in text


def test_kickoff_first_session_has_no_fresh_topic_clause():
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
    )
    assert "do NOT reopen the same topic" not in text


def test_kickoff_welcome_back_uses_time_label():
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="2 days",
        is_first_session=False,
    )
    assert "talked with this learner 2 days ago" in text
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
    # BUG 2026-06-20: when the tutor language IS English, the A1/A2 bilingual rules
    # ("[lang] → same in English" / "60% English + 40% English") collapse into the
    # SAME English sentence twice → must be replaced by single-language rules.
    assert "60% English + 40% simple English" not in p
    assert "ask in English first" not in p
    assert "Speak in short, simple, clear English" in p
    assert "say each thing ONCE" in p
    assert "Ask it ONCE" in p
    # Echo-method note + safety lines still speak the tutor language.
    assert "One short English note" in p
    assert "100% English, full empathy" in p


def test_english_tutor_a2_no_duplicate_translation():
    """Bug 2026-06-20: A2 + English tutor must NOT instruct adding an English
    'translation in parentheses' (the user-reported repeated-identical sentence)."""
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="A2", nativeLanguage="Vietnamese"),
        memory=_memory(), response_language="English")
    assert "add English translation in parentheses" not in p
    assert "ask in English first" not in p
    assert "Ask it ONCE" in p


def test_kickoff_english_tutor_says_things_once():
    """Bug 2026-06-20: greeting with English tutor language must not add an
    English 'translation' (→ duplicate). It says everything once."""
    k = build_kickoff_instructions(
        tutor_name="Nova", cefr="A2", native_language="Vietnamese",
        time_away_label_str="", is_first_session=True, response_language="English")
    assert "translation in parentheses" not in k
    assert "Say everything ONCE" in k


def test_non_english_tutor_keeps_bilingual_ratio():
    """The English-tutor guard must NOT touch other tutor languages: a non-English
    tutor at A1 still binds the CEFR ratio to response_language (not native)."""
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="A1", nativeLanguage="Vietnamese"),
        memory=_memory(), response_language="Spanish")
    assert "60% Spanish + 40% simple English" in p   # binds to response_language
    assert "60% Vietnamese" not in p                  # NOT the learner's native


def test_prompt_improvements_2026_06_20():
    """Source-lock the 2026-06-20 prompt tuning (personality + naturalness)."""
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="B2", nativeLanguage="Vietnamese"),
        memory=_memory(), response_language="English")
    # Problem 2: stronger, emotion-forward character identity.
    assert "be UNMISTAKABLY" in p
    assert "Feel things in real time and SHOW it" in p
    # Issue 1: question rule softened (no more "every reply ends with a question").
    assert "NOT on every reply" in p
    assert "NEVER re-ask a question" in p
    assert "Exactly 1 question per reply" not in p
    assert "Every reply ends with the closing question" not in p
    # Issue 3: only correct real errors, never fabricate/confirm correct English.
    assert "ONLY correct a REAL error" in p
    assert "Most replies have ZERO corrections" in p
    # Issue 4 + option-menu ban + follow-the-learner.
    assert "option-menus" in p
    assert "FOLLOW it" in p


# ── per-character differentiation (A) — style knobs are intentional ──────


def test_feedback_style_balanced_is_intentional_not_gentle_fallback():
    """DB ships feedback_style=BALANCED for every character; it must map to a
    real, distinct style — NOT silently fall back to GENTLE (2026-06-20)."""
    p = build_freetalk_prompt(
        tutor=_tutor(feedbackStyle="BALANCED"),
        user=_user(cefr="B1", nativeLanguage="Vietnamese"),
        memory=_memory(), response_language="English")
    assert "Correction style: balanced" in p
    assert "Correction style: very gentle" not in p  # not the GENTLE fallback


def test_response_length_medium_uses_cefr_default_not_override():
    """response_length=MEDIUM is explicit (CEFR-default cap), not a SHORT/LONG
    override and not a silent fallback."""
    a1 = build_freetalk_prompt(tutor=_tutor(responseLength="MEDIUM"),
        user=_user(cefr="A1"), memory=_memory(), response_language="Vietnamese")
    b2 = build_freetalk_prompt(tutor=_tutor(responseLength="MEDIUM"),
        user=_user(cefr="B2"), memory=_memory(), response_language="English")
    assert "Max 45 words per reply" in a1   # A1 CEFR default
    assert "Max 25 words per reply" in b2    # B2 CEFR default
    assert "Be punchy" not in a1             # not SHORT
    assert "Up to 60 words" not in a1        # not LONG


def test_response_length_short_long_differentiate_pacing():
    short = build_freetalk_prompt(tutor=_tutor(responseLength="SHORT"),
        user=_user(cefr="B1"), memory=_memory(), response_language="English")
    lng = build_freetalk_prompt(tutor=_tutor(responseLength="LONG"),
        user=_user(cefr="B1"), memory=_memory(), response_language="English")
    assert "Max 20 words per reply. Be punchy." in short
    assert "Up to 60 words per reply" in lng


def test_relational_anchor_surfaced_not_buried():
    """A 'Like a …' personality entry becomes a prominent vibe line, and is kept
    OUT of the comma-joined adjective list (Problem 2 / 20+ characters)."""
    p = build_freetalk_prompt(
        tutor=_tutor(personality=["Cute", "Fun", "like a best friend bear"]),
        user=_user(cefr="A2"), memory=_memory(), response_language="English")
    assert "You come across like a best friend bear" in p
    assert "Your defining traits: Cute, Fun." in p


def test_native_language_input_is_not_corrected():
    """Bug 2026-06-20: agent ran the Echo Method on the learner's VIETNAMESE
    sentence ("a more natural way is …" applied to native input + duplicated).
    Corrections must apply ONLY to English; native-language input is never an
    error to 'correct'."""
    p = build_freetalk_prompt(
        tutor=_tutor(), user=_user(cefr="A2", nativeLanguage="Vietnamese"),
        memory=_memory(), response_language="English")
    assert "Corrections apply ONLY to the learner's ENGLISH" in p
    assert "When they speak in their NATIVE" in p
    # the Echo Method numbered steps are explicitly scoped to English errors
    assert "When there IS a genuine error (in the learner's ENGLISH)" in p


# ── global app: no Vietnamese-centric hardcoding ────────────────────────


def test_global_closing_examples_are_language_neutral():
    """GLOBAL app: A1/A2 closing-question rules must NOT hardcode Vietnamese
    examples — they use {native_language} so ANY native language works."""
    es_a1 = build_freetalk_prompt(tutor=_tutor(), user=_user(cefr="A1", nativeLanguage="Spanish"),
        memory=_memory(), response_language="Spanish")
    es_a2 = build_freetalk_prompt(tutor=_tutor(), user=_user(cefr="A2", nativeLanguage="Spanish"),
        memory=_memory(), response_language="Spanish")
    assert "Bạn thích ăn gì" not in es_a1   # no hardcoded VN example
    assert "Sau giờ làm" not in es_a2
    # the rule itself is parameterised by the learner's language
    assert "ask in Spanish first" in es_a1


def test_global_default_native_language_is_english_not_vietnamese():
    """GLOBAL app: with nativeLanguage unset, the gloss default is neutral
    (English = target language), not Vietnamese."""
    p = build_freetalk_prompt(tutor=_tutor(), user={"name": "X", "cefr": "A1"},
        memory=_memory(), response_language="English")
    assert "meaning): English" in p
    assert "meaning): Vietnamese" not in p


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


# ── personalisation: learner context + time/topic kickoff (2026-06-16) ──


def test_prompt_includes_survey_facts_and_topic_ideas_subtly():
    p = build_freetalk_prompt(
        tutor=_tutor(),
        user=_user(),
        memory=_memory(),
        profile={
            "goal": "Travel & Living Abroad",
            "hobbies": ["football", "cooking"],
            "gender": "MALE",
            "age": "25-34",
        },
        learning={
            "customRoleplays": [
                {"id": 1, "title": "Order coffee in Paris", "scenario": "cafe"}
            ],
            "recentRoleplays": [{"title": "At the airport"}],
            "recentLessons": [{"title": "Asking for directions"}],
        },
        local_time="2026-06-16 19:30",
        part_of_day="evening",
    )
    assert "Travel & Living Abroad" in p          # goal
    assert "football, cooking" in p                # hobbies
    assert "Order coffee in Paris" in p            # My RolePlay (primary hook)
    assert "My RolePlay" in p
    assert "At the airport" in p                   # recent roleplay
    assert "Asking for directions" in p            # recent lesson
    assert "evening" in p                          # part of day
    assert "use SUBTLY" in p                       # guardrail
    assert "NEVER recite these facts" in p


def test_prompt_omits_learner_block_when_no_data():
    p = build_freetalk_prompt(tutor=_tutor(), user=_user(), memory=_memory())
    assert "What you quietly know about" not in p  # no section, no leakage


def test_kickoff_uses_part_of_day_and_topic_hint():
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
        part_of_day="morning",
        topic_hint="Order coffee in Paris",
    )
    assert "morning" in text
    assert "Order coffee in Paris" in text


def test_kickoff_resume_falls_back_to_global_time_away():
    # RESUMED conversation (not first session) with only a global gap → greet
    # back "across all your chats". (First-session now always introduces — see
    # test_kickoff_first_session_intros_even_with_global_gap.)
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=False,
        global_time_away_label="3 days",
    )
    assert "3 days ago" in text
    assert "across all your chats" in text


def test_kickoff_first_session_intros_even_with_global_gap():
    # Bug 2026-06-17: a returning learner who starts a NEW Freetalk topic or
    # switches to a NEW character (brand-new conversation = is_first_session)
    # must STILL get a self-introduction — the global time-away must NOT suppress
    # it into a "welcome back" message.
    text = build_kickoff_instructions(
        tutor_name="Nova",
        cefr="A1",
        native_language="Vietnamese",
        time_away_label_str="",
        is_first_session=True,
        global_time_away_label="3 days",
    )
    low = text.lower()
    assert "introduce yourself warmly as Nova" in text
    assert "freetalk companion" in low
    # Must NOT degrade into the returning-user welcome-back wording.
    assert "across all your chats" not in text


# ── topic pool (opener rotation) ──────────────────────────────────────


def test_topic_pool_collects_personal_signals_in_priority_order():
    pool = build_topic_pool(
        profile={"hobbies": ["Cooking", "Travel"]},
        learning={
            "customRoleplays": [{"title": "Order coffee"}, {"title": "Job interview"}],
            "recentRoleplays": [{"title": "At the airport"}],
            "recentLessons": [{"title": "Daily routine"}],
        },
    )
    # My RolePlay first, then hobbies, then recent roleplays, then lessons.
    assert pool == [
        "Order coffee",
        "Job interview",
        "Cooking",
        "Travel",
        "At the airport",
        "Daily routine",
    ]


def test_topic_pool_dedupes_and_skips_blanks():
    pool = build_topic_pool(
        profile={"hobbies": ["Cooking", "  ", "Cooking"]},
        learning={"customRoleplays": [{"title": "Cooking"}, {"title": ""}]},
    )
    # "Cooking" appears once despite showing up in both roleplay + hobbies.
    assert pool == ["Cooking"]


def test_topic_pool_empty_when_no_signal():
    assert build_topic_pool(None, None) == []
    assert build_topic_pool({}, {"customRoleplays": []}) == []


def test_topic_pool_enables_rotation_not_always_first():
    # A learner with several signals yields a pool >1, so random.choice in the
    # agent can rotate the opener instead of fixating on one topic every time.
    pool = build_topic_pool(
        profile={"hobbies": ["Cooking"]},
        learning={"customRoleplays": [{"title": "Order coffee"}, {"title": "Hotel"}]},
    )
    assert len(pool) >= 2
    assert "Cooking" in pool and "Order coffee" in pool
