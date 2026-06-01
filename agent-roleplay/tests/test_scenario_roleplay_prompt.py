"""Lock for the ROLEPLAY-profile (bottom-bar tab) system prompt.

The prompt at `profiles/scenario_roleplay.py` is a verbatim port of
`linaoi-roleplay/agent/roleplay_prompt.py` (production-tuned wording). If
a future refactor "tidies it up" we silently lose:

  * goodbye-FIRST-then-end_roleplay ordering → Result screen pops mid-TTS
  * the explicit `errors_json` format example → model emits malformed JSON
  * the "be generous for A1/A2" generosity rule → low-level learners stall
  * the no-grammar-correction-mid-roleplay rule → AI breaks character
  * `completed_task_orders=[...]` tool-arg name → tool call fails

Each assertion below is a separate guard so a regression points at the
exact missing phrase rather than dumping the full diff.
"""

from __future__ import annotations

import re

from profiles import scenario_roleplay


# ── Render fixture identical to backend agent-context shape ────────────────


def _ctx(**overrides):
    base = {
        "roleplay": {
            "id": 7,
            "name": "Ordering at a café",
            "scenario": "Learner orders coffee at a quiet neighborhood café.",
            "roleAI": "Friendly barista",
            "roleLearner": "Customer",
            "openingLine": "Hi there! What can I get for you today?",
            "typeLearning": "ROLEPLAY",
            "levelId": "A2",
            "keyVocabularies": ["latte", "cappuccino", "to-go"],
            "subTheme": "Daily life",
            "tasks": [
                {"id": 11, "taskOrder": 1, "title": "Greet",
                 "content": "Greet the barista politely.",
                 "example": "Hi, good morning!"},
                {"id": 12, "taskOrder": 2, "title": "Order drink",
                 "content": "Order one drink and specify size.",
                 "example": "I'd like a small latte, please."},
                {"id": 13, "taskOrder": 3, "title": "Pay & leave",
                 "content": "Pay and say goodbye politely.",
                 "example": "Thanks, have a nice day!"},
            ],
        },
        "curated": {
            "openingVariants": [],
            "taskHints": {
                "2": ["Try saying 'I'd like…'", "Mention the size: small/medium/large"],
            },
            "successCriteria": {
                "2": {"keywords": ["latte", "cappuccino", "small"], "intents": ["order_drink"]},
            },
        },
        "user": {"nativeLanguage": "Vietnamese"},
        "parentLesson": None,
    }
    base.update(overrides)
    return base


# ── §SCENARIO header reflects v3 field names correctly ────────────────────


def test_scenario_block_uses_v3_role_names():
    prompt = scenario_roleplay.build_prompt(_ctx(), learner_name="Mai")
    assert "Friendly barista" in prompt          # roleAI
    assert "Customer" in prompt                  # roleLearner
    assert "Ordering at a café" in prompt        # name
    assert "Level: A2" in prompt
    # Sub-theme & key vocab appear when present
    assert "Daily life" in prompt
    assert "latte" in prompt
    # Learner name is woven in
    assert "Mai" in prompt


def test_learner_block_when_no_name():
    prompt = scenario_roleplay.build_prompt(_ctx(), learner_name="")
    assert "has not provided a name" in prompt


# ── §CRITICAL RULES — five demo rules verbatim ────────────────────────────


def test_critical_rules_present():
    prompt = scenario_roleplay.build_prompt(_ctx())
    assert "STAY IN CHARACTER at all times" in prompt
    assert "Speak ONLY in English during the roleplay conversation" in prompt
    assert "Keep each response SHORT (1-3 sentences)" in prompt
    assert "React naturally" in prompt


# ── §TASKS — order numbers, examples, hints, criteria ─────────────────────


def test_tasks_block_renders_three_tasks_with_example_quoted():
    prompt = scenario_roleplay.build_prompt(_ctx())
    assert "Task 1:" in prompt
    assert "Task 2:" in prompt
    assert "Task 3:" in prompt
    # Examples quoted verbatim
    assert "\"I'd like a small latte, please.\"" in prompt


def test_curated_hints_and_criteria_surface():
    prompt = scenario_roleplay.build_prompt(_ctx())
    # Hints only render with the "use only if stuck" guard wording so the
    # model knows not to spill them all at once.
    assert "Hints (use only if learner is stuck)" in prompt
    assert "Try saying 'I'd like…'" in prompt
    # Detection-side keywords + intents make it to the prompt for the
    # check_tasks tool to ground on.
    assert "keywords: latte" in prompt
    assert "intents: order_drink" in prompt


# ── §TASK DETECTION — completed_task_orders matches tool signature ────────


def test_task_detection_references_correct_tool_arg_name():
    prompt = scenario_roleplay.build_prompt(_ctx())
    # The function_tool signature in agent_main.py is
    # `check_tasks(completed_task_orders: list[int])`. Prompt must use
    # the same kwarg name or the model emits the wrong tool call.
    assert "check_tasks" in prompt
    assert "completed_task_orders" in prompt
    assert "Be generous for lower levels (A1/A2)" in prompt
    assert "A single response can complete multiple tasks" in prompt


# ── §GUIDING — no grammar correction mid-roleplay ─────────────────────────


def test_no_grammar_correction_mid_roleplay():
    prompt = scenario_roleplay.build_prompt(_ctx())
    assert "do NOT correct them during roleplay" in prompt
    assert "Corrections happen in the evaluation at the end" in prompt


# ── §ENDING — goodbye FIRST, then end_roleplay; never reverse ─────────────


def test_ending_speaks_goodbye_before_end_tool():
    prompt = scenario_roleplay.build_prompt(_ctx())
    speak_idx = prompt.find("FIRST, stay in character and SPEAK a warm, polite closing line")
    tool_idx = prompt.find("THEN call `end_roleplay`")
    never_idx = prompt.find("NEVER call `end_roleplay` without speaking the goodbye line first")
    assert 0 <= speak_idx < tool_idx < never_idx, (
        "ENDING block must order: speak goodbye → call end_roleplay → never-without-goodbye warning"
    )


def test_end_roleplay_args_documented_with_format_example():
    prompt = scenario_roleplay.build_prompt(_ctx())
    # The explicit JSON shape example is what keeps the model from emitting
    # a raw list instead of a JSON string.
    assert "errors_json" in prompt
    assert "\"original\":\"...\"" in prompt
    assert "\"correction\":\"...\"" in prompt
    assert "\"explanation\":\"...\"" in prompt
    assert "comm_score" in prompt
    assert "grammar_score" in prompt
    assert "vocab_score" in prompt
    # Native language injected for evaluation text
    assert "in Vietnamese" in prompt


# ── §OPENING LINE — comes from curated > rp.openingLine ───────────────────


def test_opening_line_falls_back_to_rp_when_no_curated():
    prompt = scenario_roleplay.build_prompt(_ctx())
    assert "\"Hi there! What can I get for you today?\"" in prompt
    # Anti-meta rule on the opening line
    assert "Do NOT add any meta-commentary" in prompt


def test_curated_opening_variant_is_picked_when_present():
    ctx = _ctx()
    ctx["curated"]["openingVariants"] = ["Hey there, welcome in!"]
    prompt = scenario_roleplay.build_prompt(ctx)
    # When only ONE variant is supplied random.choice still picks it
    assert "\"Hey there, welcome in!\"" in prompt


# ── §MESSAGE FORMATTING ───────────────────────────────────────────────────


def test_bubble_separator_documented():
    prompt = scenario_roleplay.build_prompt(_ctx())
    assert "<<<NEXT>>>" in prompt


# ── Native language defaults to Vietnamese when missing ───────────────────


def test_native_language_default_is_vietnamese():
    ctx = _ctx()
    ctx["user"] = {}
    prompt = scenario_roleplay.build_prompt(ctx)
    assert "in Vietnamese" in prompt


# ── No leftover paraphrased / terse wording from prior version ────────────


def test_no_legacy_terse_wording():
    """The previous (paraphrased) version used '=== GUIDING ===' /
    'react naturally — don't be robotic.' / 'STAY IN CHARACTER at all
    times — you ARE the persona.' (em-dash form). Any of those would
    signal a partial revert. Lock to the verbatim demo wording."""
    prompt = scenario_roleplay.build_prompt(_ctx())
    # Section header must include full "THE LEARNER"
    assert "=== GUIDING THE LEARNER ===" in prompt
    assert re.search(r"=== GUIDING ===\n", prompt) is None
    # Demo wording uses full sentence ending in period, not em-dash phrase
    assert "STAY IN CHARACTER at all times. You ARE the persona" in prompt
