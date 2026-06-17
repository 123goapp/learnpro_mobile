"""Regression: Demo Step-3 feedback quotes the learner's REAL pronunciation
score, not an invented one (2026-06-12).

Before: the prompt said "a pronunciation score may be provided by the system via
report_pronunciation_score" but NOTHING fed the score to the LLM — so the tutor
made up a number. Azure scoring also ran as a fire-and-forget task off the STT
event, racing (and usually losing to) the reply.

Fix: score inside `Agent.on_user_turn_completed` — the pipeline AWAITS this hook
BEFORE the LLM replies, so the real Azure score is injected into the turn context
as an authoritative `[PRONUNCIATION TELEMETRY ...]` system note the tutor must
quote verbatim. Race-free: the score is in context for THIS reply.

Locks: the hook is wired; scoring is awaited (not fire-and-forget); the score
note is injected via turn_ctx; the prompt forbids inventing a number.
"""

from __future__ import annotations

from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent


def _agent_src() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


def _prompt_src() -> str:
    return (AGENT_DIR / "prompt_builder.py").read_text(encoding="utf-8")


def test_filtered_agent_has_on_user_turn_completed_hook():
    src = _agent_src()
    assert "async def on_user_turn_completed(self, turn_ctx, new_message)" in src
    # the hook delegates to the entrypoint-attached scoring closure
    assert "_on_user_turn_cb" in src


def test_score_closure_awaits_assessment_and_injects_real_number():
    src = _agent_src()
    assert "async def _score_and_inject_turn(" in src
    # score is AWAITED (race-free), not fire-and-forget
    assert "await asyncio.wait_for(_assess_and_broadcast(text)" in src
    # the real number is injected into the reply context as a system note
    assert 'turn_ctx.add_message(role="system"' in src
    assert "PRONUNCIATION TELEMETRY" in src
    assert "round(scores.pron_score)" in src
    # the closure is wired onto the agent
    assert "agent._on_user_turn_cb = _score_and_inject_turn" in src


def test_scoring_gates_on_total_and_content_with_result_codes():
    """2026-06-17 FSM refactor: PASS requires BOTH overall pron >= threshold AND the
    words matching the target phrase (content_matches) — wrong words at high pron
    must NOT pass (Bug #2). The per-turn note is PURE DATA ending in result=<CODE>;
    behaviour lives in the prompt's RESULT CODES (Bug #3: no imperative prose to leak)."""
    src = _agent_src()
    assert "from demo_content import content_matches" in src
    assert "content_ok = content_matches(" in src
    assert "pron_ok = scores.pron_score >= _PRON_PASS_THRESHOLD" in src
    assert "passed = pron_ok and content_ok" in src
    for code in ("PASS", "LOW_PRON_RETRY", "WRONG_WORDS_RETRY", "RETRY_LIMIT", "ROLEPLAY_DONE"):
        assert code in src
    assert "INTERNAL DATA" in src
    assert "result={result}" in src
    # extract_weakest only NAMES the hardest word (LOW_PRON_RETRY branch)
    assert "extract_weakest(scores.raw)" in src


def test_prompt_step3_and_result_codes_drive_behaviour():
    # 2026-06-17 FSM: Step 3 is short (praise first, state EXACT overall number,
    # never invent); the per-result behaviour lives in the RESULT CODES section.
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    low = p.lower()
    assert "praise first" in low
    assert "overall number" in low
    assert "never invent or round" in low
    assert "RESULT CODES" in p
    for code in ("result=PASS", "result=LOW_PRON_RETRY", "result=WRONG_WORDS_RETRY",
                 "result=RETRY_LIMIT", "result=ROLEPLAY_DONE"):
        assert code in p
    # general guidance (not word-by-word) + wrong words not confirmed
    assert "hardest words" in low
    assert "word-by-word" in low
    assert "do not confirm it as correct" in low


def test_agent_advances_hook_and_teach_on_learner_turns():
    # 2026-06-17 v2: the learner's turns drive the early steps deterministically so
    # scoring always reaches PRACTICE (Bug ①). HOOK turn → advance + return (the
    # "ready" is not scored); TEACH turn → advance then score the attempt; WRAPUP →
    # return (demo ending).
    src = _agent_src()
    assert "if step is DemoStep.WRAPUP:" in src
    assert "if step is DemoStep.HOOK:" in src
    assert "if step is DemoStep.TEACH:" in src
    # after the TEACH→PRACTICE advance, `step` is refreshed so scoring runs
    assert "step = sess_state.current_step" in src


def test_prompt_locks_response_language_against_mirroring():
    # Bug ③: STT mis-detects unclear English as another language → tutor must NOT
    # mirror/switch; always speak the response language.
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    low = p.lower()
    assert "never mirror or switch to that language" in low
    assert "always speak in" in low


def test_retry_streak_capped_at_three_then_move_on():
    src = _agent_src()
    assert "_PRON_PASS_THRESHOLD" in src and "_MAX_PRON_RETRIES" in src
    assert "low_score_streak" in src
    assert "pron_ok = scores.pron_score >= _PRON_PASS_THRESHOLD" in src
    assert "sess_state.low_score_streak = 0" in src
    assert "sess_state.low_score_streak += 1" in src
    assert "RETRY_LIMIT" in src
    assert "streak >= _MAX_PRON_RETRIES" in src


def test_fsm_agent_driven_and_wrapup_auto_end():
    """2026-06-17 v2: ALL FSM advances are AGENT-driven (the LLM tool was unreliable
    → FSM stuck at TEACH → no scoring/Done). Learner's first turn moves Hook→Teach;
    their next turn (the attempt) moves Teach→Practice; PRACTICE→ROLEPLAY→WRAPUP on
    the scored signal; Done auto-emits at WRAPUP (Tab 1 style)."""
    src = _agent_src()
    assert "self.current_step: DemoStep = DemoStep.HOOK" in src
    assert "def advance_step(" in src
    # agent-driven early advances (no LLM advance tool)
    assert "if step is DemoStep.HOOK:" in src
    assert "if step is DemoStep.TEACH:" in src
    assert "sess_state.advance_step()" in src
    assert "advance_demo_step" not in src
    # auto-end on the WRAPUP step
    assert "_at_wrapup = sess_state.current_step is DemoStep.WRAPUP" in src
    assert "_end_signal or _at_wrapup" in src
    # old fragile counters fully gone
    assert "wrapup_pending" not in src
    assert "step3_done" not in src


def test_prompt_result_codes_cap_retries():
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    # retry cap now lives in the RESULT CODES (RETRY_LIMIT after 3 tries)
    assert "RESULT CODES" in p
    assert "result=RETRY_LIMIT" in p
    assert "tried 3 times" in p
    assert "[[DEMO_DONE]]" in p


def test_agent_passes_tutor_personality_to_prompt():
    src = _agent_src()
    assert "tutor_personality" in src
    assert "tutor_block.get(\"personality\")" in src
    assert "tutor_personality=tutor_personality" in src


def test_assessment_returns_scores_for_injection():
    src = _agent_src()
    # _assess_and_broadcast must RETURN the scores so the hook can read them
    assert "return scores" in src


def test_scoring_not_fire_and_forget_on_stt_event():
    src = _agent_src()
    # The old racing path (create_task off the STT transcript event) is gone.
    assert "asyncio.create_task(_assess_and_broadcast(text))" not in src


def test_prompt_forbids_inventing_a_score():
    # 2026-06-17 FSM: the tutor states the EXACT system number, never invents/rounds,
    # and states NO number when there is no telemetry.
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    low = p.lower()
    assert "never invent or round" in low
    assert "with no number" in low
    # the dead `report_pronunciation_score` reference is gone
    assert "report_pronunciation_score" not in p


def test_prompt_step4_waits_for_one_sentence():
    """2026-06-17 (Bug #1): Step 4 must SET UP the scenario, ASK, and WAIT for the
    learner's one sentence — NOT flow straight into the wrap-up (the rushing wording
    that skipped the roleplay). The system returns ROLEPLAY_DONE, THEN the wrap-up."""
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    assert "70–95" not in p and "70-95" not in p
    step4 = p[p.index("STEP 4 — REAL-LIFE ROLEPLAY"):p.index("STEP 5 — EXPANSION")]
    assert "WAIT" in step4
    assert "do NOT wrap up yet" in step4
    assert "ROLEPLAY_DONE" in step4
    assert "never invent" in step4.lower()
    # the old rushing wording is gone
    assert "FLOW STRAIGHT" not in step4
