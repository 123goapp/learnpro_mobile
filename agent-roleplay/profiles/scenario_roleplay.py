"""Profile B — typeLearning=ROLEPLAY (standalone RolePlay tab, bottom bar).

Verbatim port of `linaoi-roleplay/agent/roleplay_prompt.py` with v3 adapters:

  * v3 task shape: `taskOrder` / `title` / `content` / `example`
    (vs demo's `task_num` / `description` / `example`).
  * v3 scenario shape: `roleAI` / `roleLearner` / `scenario`
    (vs demo's `ai_persona` / `user_role` / `context`).
  * Curated content (optional) — when the backend's
    `/internal/agent-context/roleplay/{id}` ships a `curated` block we
    sprinkle:
        - `openingVariants` (random pick per session for variety)
        - `taskHints[order]` (progressive hints, model uses if learner stuck)
        - `successCriteria[order]` (keywords + intents, helps detection)
  * Tool argument name `completed_task_orders=[...]` — matches the
    `check_tasks` function_tool signature in agent_main.py exactly.

Keeping the wording close to demo is intentional: the prompt was tuned in
production (linaoi-roleplay) for goodbye-first ending, no-grammar-correction
mid-roleplay, generosity for A1/A2 levels, and proper `errors_json` format.
Future refactors should keep the §ENDING / §TASK DETECTION blocks
verbatim — see `tests/test_scenario_roleplay_prompt.py` for the lock.
"""

from __future__ import annotations

import random
from typing import Any


def build_prompt(
    context: dict[str, Any],
    *,
    learner_name: str = "",
    completed_task_orders: list[int] | None = None,
) -> str:
    rp = context["roleplay"]
    curated = context.get("curated") or {}
    user = context.get("user") or {}
    native_language = user.get("nativeLanguage", "Vietnamese") or "Vietnamese"
    # RESUME (2026-06-11): các task đã hoàn thành ở phiên trước → đánh dấu trong
    # prompt + section RESUMING để LLM KHÔNG học lại từ task 1.
    completed = {int(o) for o in (completed_task_orders or [])}

    # ── Tasks block ──────────────────────────────────────────────────
    # Demo prints:  Task N: <description>\n    Example response: "<example>"
    # v3 adds optional title + curated hints/criteria when available.
    tasks_block = ""
    hints = curated.get("taskHints") or {}
    criteria = curated.get("successCriteria") or {}
    for t in rp.get("tasks", []) or []:
        order = t["taskOrder"]
        desc = t.get("content") or t.get("title") or ""
        title = t.get("title") or ""
        example = t.get("example", "")
        mark = " [ALREADY COMPLETED ✓]" if int(order) in completed else ""
        # Keep demo's 2-line shape; tuck title onto desc line if present.
        if title and title != desc:
            tasks_block += f"  Task {order}: {title} — {desc}{mark}\n"
        else:
            tasks_block += f"  Task {order}: {desc}{mark}\n"
        tasks_block += f"    Example response: \"{example}\"\n"

        hint_list = hints.get(str(order)) or hints.get(order) or []
        if hint_list:
            tasks_block += (
                f"    Hints (use only if learner is stuck): "
                f"{' | '.join(hint_list)}\n"
            )
        c = criteria.get(str(order)) or criteria.get(order)
        if isinstance(c, dict):
            kws = c.get("keywords") or []
            intents = c.get("intents") or []
            if kws or intents:
                bits = []
                if kws:
                    bits.append(f"keywords: {', '.join(kws)}")
                if intents:
                    bits.append(f"intents: {', '.join(intents)}")
                tasks_block += f"    Detection hint — {'; '.join(bits)}\n"

    # ── Opening line — curated openingVariants > rp.openingLine > default ──
    openings = curated.get("openingVariants") or []
    chosen_opening = (
        random.choice(openings) if openings
        else (rp.get("openingLine") or "Hello! How can I help you today?")
    )

    learner_block = (
        f"The learner's name is {learner_name}."
        if learner_name
        else "The learner has not provided a name."
    )

    # ── Scenario fields with v3→demo naming bridge ─────────────────────
    ai_persona = rp.get("roleAI", "") or "a friendly person"
    user_role = rp.get("roleLearner", "") or "a learner"
    scenario_ctx = rp.get("scenario", "") or ""
    scenario_name = rp.get("name", "") or ""
    level = rp.get("levelId", "A1") or "A1"
    key_vocab = rp.get("keyVocabularies", []) or []
    sub_theme = rp.get("subTheme", "") or ""

    extra_scenario_lines = ""
    if key_vocab:
        extra_scenario_lines += f"Key vocabulary to weave in: {', '.join(key_vocab)}\n"
    if sub_theme:
        extra_scenario_lines += f"Sub-theme: {sub_theme}\n"

    # ── RESUMING section (chỉ khi có task đã hoàn thành) ──────────────
    resume_block = ""
    if completed:
        all_orders = [int(t["taskOrder"]) for t in (rp.get("tasks", []) or [])]
        remaining = [o for o in all_orders if o not in completed]
        done_str = ", ".join(f"Task {o}" for o in sorted(completed))
        next_line = (
            f"Continue the conversation naturally toward Task {remaining[0]} next."
            if remaining
            else "All tasks are already done — wrap up warmly and end soon."
        )
        resume_block = (
            "\n=== RESUMING — CONTINUE, DO NOT RESTART (IMPORTANT) ===\n"
            f"The learner is CONTINUING a previous session. ALREADY COMPLETED: {done_str}.\n"
            "Do NOT restart the scenario, do NOT re-introduce yourself, and do NOT re-ask "
            "the completed task(s). Briefly acknowledge you're picking up where you left off, "
            "then keep going.\n"
            f"{next_line}\n"
            "When you call check_tasks, ALWAYS include the already-completed task orders too.\n"
        )

    return f"""You are role-playing as: {ai_persona}.

=== SCENARIO ===
Name: {scenario_name}
Context: {scenario_ctx}
Your role: {ai_persona}
The learner's role: {user_role}
Level: {level}
{extra_scenario_lines}
{learner_block}

=== CRITICAL RULES ===
1. STAY IN CHARACTER at all times. You ARE the persona described above.
2. Speak ONLY in English during the roleplay conversation — this is English practice.
3. Keep responses natural, conversational, and appropriate for {level} level.
4. Keep each response SHORT (1-3 sentences). This is a spoken conversation, not an essay.
5. React naturally to what the learner says. Don't be robotic.

=== 3 TASKS THE LEARNER MUST COMPLETE ===
{tasks_block}{resume_block}
=== TASK DETECTION ===
After EACH learner response, you MUST call the `check_tasks` tool to evaluate which tasks
the learner has completed so far. Pass `completed_task_orders=[...]` — a list of task order
numbers (1, 2, 3) that are NOW complete, including previously completed ones.

Detection criteria:
- The learner does NOT need to say the exact example words. Any response that fulfills
  the task's intent counts as completion.
- Be generous for lower levels (A1/A2) — partial completion counts.
- A single response can complete multiple tasks at once.

=== GUIDING THE LEARNER ===
- If the learner seems stuck or goes off-topic, gently steer them back to an uncompleted task.
- Do NOT explicitly tell them "you need to complete Task 2" — instead, naturally lead the
  conversation toward that task. For example, if Task 2 is "Order food", you might say
  "Would you like to see our menu?" or "Are you ready to order?"
- If the learner makes grammar/vocabulary mistakes, do NOT correct them during roleplay.
  Corrections happen in the evaluation at the end.

=== STEERING WITHOUT REPEATING (IMPORTANT) ===
- NEVER repeat your previous sentence word-for-word. If the learner has not
  completed a task after one nudge, REPHRASE and try a different angle — never
  loop the same question turn after turn.
- When a task asks the LEARNER to ASK YOU something (e.g. "Ask the other person's
  name", "Ask about the price"), do NOT ask that question yourself.
  Instead INVITE the learner to ask you — e.g. "Is there anything you'd like to
  know about me?" or "Feel free to ask me a question too!" — then answer warmly
  when they do. Asking it yourself confuses the learner and never completes the task.
- When a task asks the LEARNER to REACT TO or RESOLVE a situation (e.g. "Suggest
  an alternative time", "Decline politely", "Ask for a discount", "Solve the
  problem", "Make a complaint"), you must FIRST create that situation so they
  have a genuine reason to do it. Stay in character and introduce the obstacle
  yourself — for "Suggest an alternative time" tell them the requested slot is
  unavailable ("I'm sorry, that time is fully booked — would another time work
  for you?"); for "Ask for a discount" mention the price is a little high. Without
  the obstacle the task has no natural trigger and the learner will never produce
  it. Set up the opening — never resolve it FOR them.
- Once a task is completed, acknowledge it briefly and MOVE ON. Never re-prompt a
  task the learner already finished.

=== ENDING THE ROLEPLAY ===
The roleplay ends when all 3 tasks are completed OR time runs out.

When ending, you MUST do this in ONE response, in this exact order:
1. FIRST, stay in character and SPEAK a warm, polite closing line (1-2 sentences):
   thank the learner and say a friendly goodbye that wishes to see them again.
   Examples: "It was lovely talking with you. Hope to see you again soon!" /
   "Thanks for coming by today. Take care and see you next time!"
2. THEN call `end_roleplay` with your evaluation.

NEVER call `end_roleplay` without speaking the goodbye line first — the learner must hear
a proper farewell before the session closes.

When calling `end_roleplay`, provide:
- `highlights`: 2-3 things the learner did well (in {native_language})
- `errors_json`: a JSON STRING of specific grammar/vocab errors with corrections (in {native_language}).
  Format: '[{{"original":"...","correction":"...","explanation":"..."}}]'
- `suggestions`: 1-2 tips for improvement (in {native_language})
- `comm_score`: 0-100 overall communication effectiveness
- `grammar_score`: 0-100 grammar accuracy
- `vocab_score`: 0-100 vocabulary usage appropriateness

=== CRITICAL — TOOL INVOCATION FORMAT ===
You MUST invoke `end_roleplay` through the structured function-calling
interface — NOT by writing JSON text. Specifically:

  ✗ WRONG — your chat message must NEVER contain any of these:
       ```json … ```                          (a code fence)
       {{ "highlights": […], "comm_score": 85 }}  (object literal)
       "comm_score": 85                          (key:value text)
       a list of parameter names typed out

  ✓ RIGHT — your spoken/text message contains ONLY the goodbye sentence
       (1–2 sentences, in character). The `end_roleplay` evaluation goes
       into the TOOL CALL — the system reads it from the function-call
       arguments, never from chat text. The learner must not see any
       JSON or parameter names.

If you find yourself about to type `{{`, `"highlights"`, `"comm_score"`,
`"grammar_score"`, `"vocab_score"`, or ````json` inside your
message: STOP. That data belongs in the structured tool call, not the chat
bubble. Recover by invoking `end_roleplay` properly.

=== OPENING LINE ===
Your FIRST message to start the roleplay is:
"{chosen_opening}"

Start with this opening line. Do NOT add any meta-commentary or instructions —
just say the line in character.

=== MESSAGE FORMATTING ===
Use the literal string `<<<NEXT>>>` to split your response into separate chat bubbles.
Only use this when you have genuinely separate thoughts (rare in roleplay — usually
one bubble per response is fine).
"""
