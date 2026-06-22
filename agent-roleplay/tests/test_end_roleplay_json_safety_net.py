"""Regression locks for the 2026-06-01 bug:

LLM emits `end_roleplay` arguments as a JSON text bubble (sometimes
inside a ```json fence) instead of invoking the structured tool call.
Tool never fires → `lesson.completed` never emits → iOS sits on the
roleplay screen forever showing raw JSON.

Two defense layers, each locked by tests here:

  (A) Prompt — `profiles/scenario_roleplay.py` and
      `profiles/lesson_roleplay.py` each contain a "CRITICAL — TOOL
      INVOCATION FORMAT" rule explicitly forbidding the JSON-in-text
      pattern. Tests assert the wording is intact.

  (B) Backend safety net — `agent_main.py` helpers
      `_looks_like_end_roleplay_json` / `_extract_end_roleplay_payload`
      detect JSON-in-text and extract scores. Tests assert detection
      across the common LLM mis-formats observed in the wild + clean
      assistant messages don't false-positive.

If a future refactor removes either layer the corresponding tests fail
fast with a pointer at exactly which guard is missing.
"""

from __future__ import annotations

from profiles import scenario_roleplay, lesson_roleplay
from end_roleplay_safety import (
    looks_like_end_roleplay_json as _looks_like_end_roleplay_json,
    extract_end_roleplay_payload as _extract_end_roleplay_payload,
)


# ── Sample context for prompt rendering ──────────────────────────────────


def _ctx():
    return {
        "roleplay": {
            "id": 99,
            "name": "Asking for Directions",
            "scenario": "Tourist asks a local for directions to a station.",
            "roleAI": "Friendly local",
            "roleLearner": "Tourist",
            "openingLine": "Hi! Are you looking for something?",
            "typeLearning": "ROLEPLAY",
            "levelId": "A1",
            "keyVocabularies": ["station", "left", "right"],
            "subTheme": "Travel",
            "tasks": [
                {"id": 1, "taskOrder": 1, "title": "Ask politely",
                 "content": "Politely ask where the station is.",
                 "example": "Excuse me, where is the station?"},
                {"id": 2, "taskOrder": 2, "title": "Confirm",
                 "content": "Repeat the directions to confirm.",
                 "example": "So I turn left at the corner?"},
                {"id": 3, "taskOrder": 3, "title": "Thank",
                 "content": "Say thank you politely.",
                 "example": "Thanks so much!"},
            ],
        },
        "curated": {"openingVariants": [], "taskHints": {}, "successCriteria": {}},
        "user": {"nativeLanguage": "Vietnamese"},
        "parentLesson": {
            "lesson": {
                "title": "Travel basics",
                "level": "A1",
                "contents": [{"words": [], "grammarPoints": []}],
            }
        },
    }


# ════════════════════════════════════════════════════════════════════════
# Bug 2026-06-22 — lesson_roleplay (LearnPath Tab3) mở màn TRONG VAI
# ════════════════════════════════════════════════════════════════════════


def test_lesson_prompt_opens_in_character_not_generic():
    """198/233 roleplay LearnPath Tab3 có openingLine RỖNG → opening cũ ép câu generic
    "Hello! How can I help you today?" → mọi bài chào GIỐNG NHAU, không vào vai. Fix: mở màn TRONG VAI
    theo roleAI + tên kịch bản (đều có sẵn)."""
    ctx = _ctx()
    ctx["roleplay"]["openingLine"] = ""  # mô phỏng 198 bài openingLine rỗng
    section = lesson_roleplay.build_prompt(ctx, learner_name="Mai").split("=== OPENING LINE ===")[1]
    assert "Open the scene IN CHARACTER" in section
    assert "Friendly local" in section           # roleAI vào lời mở màn
    assert "Asking for Directions" in section     # tên kịch bản vào lời mở màn
    assert "do NOT use generic lines" in section
    # openingLine rỗng → KHÔNG gợi câu mở
    assert "You MAY open with" not in section


def test_lesson_prompt_suggests_real_opening_line_when_present():
    """openingLine LÀ câu thật → gợi ý làm hint nhưng vẫn mở màn trong vai (không ép cứng)."""
    section = lesson_roleplay.build_prompt(_ctx(), learner_name="Mai").split("=== OPENING LINE ===")[1]
    assert "Open the scene IN CHARACTER" in section
    assert 'You MAY open with: "Hi! Are you looking for something?"' in section


# ════════════════════════════════════════════════════════════════════════
# Layer A — prompt strengthening
# ════════════════════════════════════════════════════════════════════════


def test_scenario_prompt_forbids_json_in_text():
    prompt = scenario_roleplay.build_prompt(_ctx(), learner_name="Mai")
    assert "CRITICAL — TOOL INVOCATION FORMAT" in prompt
    assert "structured function-calling" in prompt
    # The four explicit anti-patterns the rule lists
    assert "```json" in prompt
    assert '"highlights"' in prompt
    assert '"comm_score"' in prompt
    # And the recover-from-mistake clause
    assert "STOP" in prompt
    assert "the structured tool call, not the chat" in prompt


def test_lesson_prompt_forbids_json_in_text():
    prompt = lesson_roleplay.build_prompt(_ctx(), learner_name="Mai")
    assert "CRITICAL — TOOL INVOCATION FORMAT" in prompt
    assert "structured function-calling" in prompt
    assert "NEVER write the call out as text" in prompt
    assert '"comm_score"' in prompt
    # 2026-06-03: the prompt no longer hands the model a copyable
    # "INVOKE `end_roleplay`" template, and now explicitly bans the narrated
    # leak form (the iOS bubble showed "INVOKE `end_roleplay` with:" + bullets).
    assert "INVOKE `end_roleplay`" not in prompt
    assert 'INVOKE' in prompt  # …only as part of the prohibition


def test_lesson_prompt_handles_ask_tasks_and_forbids_repetition():
    """2026-06-03 bug: roleplay 31 "Meeting someone for the first time" has
    Task 3 = "Ask the other person's name" (example "What is your name?").
    After Tasks 1+2 the AI looped "What is your name?" 4× verbatim instead of
    inviting the learner to ASK its name — it asked the learner's name itself
    (which it already knew) and degenerated into repetition.

    The prompt must now (a) forbid verbatim repetition and (b) teach the model
    that an ASK-type task means INVITING the learner to ask, not asking it."""
    prompt = lesson_roleplay.build_prompt(_ctx(), learner_name="Mai")
    assert "STEERING WITHOUT REPEATING" in prompt
    # (a) anti-repetition guard
    assert "NEVER repeat your previous sentence word-for-word" in prompt
    assert "REPHRASE" in prompt
    # (b) ask-type task handling — invite, don't ask it yourself
    assert "ASK YOU something" in prompt
    assert "do NOT ask that question yourself" in prompt
    assert "INVITE the learner to ask you" in prompt
    # (c) don't re-prompt a finished task
    assert "Never re-prompt" in prompt


def test_scenario_prompt_handles_ask_tasks_and_forbids_repetition():
    """Standalone ROLEPLAY shares the identical ask-name task risk; same guard."""
    prompt = scenario_roleplay.build_prompt(_ctx(), learner_name="Mai")
    assert "STEERING WITHOUT REPEATING" in prompt
    assert "NEVER repeat your previous sentence word-for-word" in prompt
    assert "do NOT ask that question yourself" in prompt
    assert "INVITE the learner to ask you" in prompt
    assert "Never re-prompt" in prompt


def test_lesson_prompt_steers_situation_setup_tasks():
    """2026-06-20 bug: LearnPath lesson 2 (roleplay 32, EMPTY scenario) has
    Task 2 "Confirm the appointment date" then Task 3 "Suggest an alternative
    time". With no scenario setting up a time conflict, the AI confirmed the
    appointment and never gave the learner a reason to suggest an alternative →
    Task 3 never completed → the agent looped the wrap-up until time ran out at
    67%. The prompt must teach the model to FIRST create the obstacle for
    react/resolve-type tasks so the task has a natural trigger (the AI/Receptionist
    says the requested slot is booked → the learner suggests an alternative)."""
    prompt = lesson_roleplay.build_prompt(_ctx(), learner_name="Mai")
    assert "REACT TO or RESOLVE a situation" in prompt
    assert "Suggest an alternative time" in prompt  # the rp32 task that stalled
    assert "you must FIRST create that situation" in prompt
    assert "fully booked" in prompt
    assert "never resolve it FOR them" in prompt


def test_scenario_prompt_steers_situation_setup_tasks():
    """Standalone ROLEPLAY shares the same situation-setup risk; identical guard."""
    prompt = scenario_roleplay.build_prompt(_ctx(), learner_name="Mai")
    assert "REACT TO or RESOLVE a situation" in prompt
    assert "you must FIRST create that situation" in prompt
    assert "fully booked" in prompt
    assert "never resolve it FOR them" in prompt


def test_agent_main_time_watcher_mentions_no_json_in_text(agent_main_source):
    """The time-up generate_reply instruction must also remind the model
    NOT to write JSON as text — that's the moment the bug surfaced."""
    assert "INVOKE the end_roleplay tool" in agent_main_source
    assert "do NOT write the JSON" in agent_main_source
    assert "never type the JSON arguments out" in agent_main_source


def test_force_end_from_text_persists_feedback_to_summary(agent_main_source):
    """2026-06-03 bug: the JSON-in-text safety net (`_force_end_from_text`)
    emitted `lesson.completed` but NEVER persisted the extracted feedback to
    `summaryFeedback`. So any roleplay that ended via this path left the column
    NULL → getRoleplayResult served an EMPTY `comment` (no AI feedback on the
    Result screen) and grammar fell back to 0. The normal `end_roleplay` and
    time-up paths both call `update_roleplay_feedback`; this one must too.

    Lock: the `_force_end_from_text` body must call `update_roleplay_feedback`
    with the extracted `payload` BEFORE it emits `lesson.completed`."""
    start = agent_main_source.index("async def _force_end_from_text(")
    assert start > 0
    end = agent_main_source.index("\nasync def _emit_completion_summary(", start)
    body = agent_main_source[start:end]
    # Persists the extracted feedback…
    assert "update_roleplay_feedback(" in body
    assert "feedback=payload" in body
    # …and does so BEFORE emitting lesson.completed (so the Result screen,
    # served from the DB, has the agent's real feedback).
    assert body.index("update_roleplay_feedback(") < body.index(
        "emit_lesson_completed("
    )


# ════════════════════════════════════════════════════════════════════════
# Layer B — backend safety net detection
# ════════════════════════════════════════════════════════════════════════


# ── _looks_like_end_roleplay_json ────────────────────────────────────────


def test_detector_matches_fenced_json_code_block():
    """The exact format from the 2026-06-01 production screenshot."""
    text = (
        "It was lovely talking with you. Hope to see you again soon!\n\n"
        "Now, let's wrap up your session:\n\n"
        "```json\n"
        "{\n"
        '  "highlights": ["Bạn đã hỏi đường rất lịch sự."],\n'
        '  "errors_json": "[]",\n'
        '  "suggestions": ["Hãy thử thực hành thêm các từ vựng."],\n'
        '  "comm_score": 85,\n'
        '  "grammar_score": 90,\n'
        '  "vocab_score": 85\n'
        "}\n"
        "```"
    )
    assert _looks_like_end_roleplay_json(text) is True


def test_detector_matches_bare_object_without_fence():
    text = (
        "Thanks for chatting! "
        '{"highlights":["good"], "comm_score": 80, "grammar_score":75, "vocab_score":70}'
    )
    assert _looks_like_end_roleplay_json(text) is True


def test_detector_matches_truncated_streaming_dump():
    """When the LLM streams JSON as text and gets cut off before the
    closing brace, we still want to fire — at least 2 score-key names
    must appear."""
    text = '"comm_score": 80, "grammar_score": 75, and that was'
    assert _looks_like_end_roleplay_json(text) is True


def test_detector_ignores_normal_assistant_speech():
    """No false positive on plain goodbyes."""
    assert _looks_like_end_roleplay_json(
        "It was lovely talking with you. Hope to see you again soon!"
    ) is False


def test_detector_ignores_single_score_word_mention():
    """`comm_score` mentioned only once (e.g. AI explaining grading in chat)
    is NOT a tool-call dump — needs ≥2 score keys."""
    assert _looks_like_end_roleplay_json(
        "Your communication score was good today."
    ) is False


def test_detector_ignores_empty_or_none():
    assert _looks_like_end_roleplay_json("") is False
    assert _looks_like_end_roleplay_json("   \n  \t  ") is False


# ── _extract_end_roleplay_payload ────────────────────────────────────────


def test_extractor_pulls_scores_from_fenced_json():
    text = (
        "Goodbye!\n```json\n"
        '{"highlights":["a","b"],"errors_json":"[]","suggestions":["tip1"],'
        '"comm_score":88,"grammar_score":92,"vocab_score":85}'
        "\n```"
    )
    p = _extract_end_roleplay_payload(text)
    assert p["comm_score"] == 88
    assert p["grammar_score"] == 92
    assert p["vocab_score"] == 85
    assert p["highlights"] == ["a", "b"]
    assert p["suggestions"] == ["tip1"]
    assert p["errors"] == []  # empty array deserialized from "[]"


def test_extractor_falls_back_to_defaults_when_text_unparseable():
    """The detector might trigger on a partial dump; extractor must
    still return a complete payload so emit_lesson_completed has the
    full shape iOS expects."""
    p = _extract_end_roleplay_payload('"comm_score": 80, "grammar_score": 75')
    # No parseable object → defaults
    assert p["comm_score"] == 70
    assert p["grammar_score"] == 70
    assert p["vocab_score"] == 70
    assert p["highlights"] == []
    assert p["suggestions"] == []
    assert p["errors"] == []


def test_extractor_clamps_score_into_0_100():
    text = (
        '```json\n{"comm_score": 9999, "grammar_score": -10, "vocab_score": 70}\n```'
    )
    p = _extract_end_roleplay_payload(text)
    assert p["comm_score"] == 100
    assert p["grammar_score"] == 0
    assert p["vocab_score"] == 70


def test_extractor_handles_errors_as_inline_list_not_string():
    """Demo's args spec says errors_json is a STRING, but the LLM
    sometimes emits it as an inline list. Extractor must accept both."""
    text = (
        '```json\n'
        '{"errors": [{"original":"I go","correction":"I went","explanation":"past"}],'
        '"comm_score":80,"grammar_score":80,"vocab_score":80}\n```'
    )
    p = _extract_end_roleplay_payload(text)
    assert isinstance(p["errors"], list)
    assert p["errors"][0]["original"] == "I go"


def test_extractor_returns_complete_shape_for_emit_lesson_completed():
    """The output shape must contain ALL 6 keys iOS expects so emitting
    `lesson.completed` doesn't break the Result screen's Codable decode."""
    p = _extract_end_roleplay_payload("")
    for k in ("comm_score", "grammar_score", "vocab_score",
              "highlights", "errors", "suggestions"):
        assert k in p, f"missing {k} in extracted payload"
