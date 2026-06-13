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


def test_injects_weakest_word_and_phoneme_for_targeted_correction():
    src = _agent_src()
    assert "from pron_detail import extract_weakest" in src
    assert "extract_weakest(scores.raw)" in src
    assert "WEAKEST" in src  # weakest word/phoneme appended to the telemetry note


def test_prompt_step3_corrects_the_specific_weak_sound():
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    step3 = p[p.index("STEP 3 — PRONUNCIATION PRACTICE"):p.index("STEP 4 — REAL-LIFE ROLEPLAY")]
    assert "WEAKEST word" in step3 or "weakest word" in step3.lower()
    assert "do NOT guess which sound was wrong" in step3


def test_retry_streak_capped_at_three_then_move_on():
    src = _agent_src()
    # threshold + cap are defined (env-overridable) and the streak is tracked
    assert "_PRON_PASS_THRESHOLD" in src and "_MAX_PRON_RETRIES" in src
    assert "low_score_streak" in src
    # below threshold increments; passing attempt resets to 0
    assert "scores.pron_score < _PRON_PASS_THRESHOLD" in src
    assert "sess_state.low_score_streak = 0" in src
    # the note tells the tutor the retry count and when to stop
    assert "[RETRY" in src
    assert "RETRY LIMIT" in src
    assert "streak >= _MAX_PRON_RETRIES" in src


def test_prompt_has_persistence_retry_rule():
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    assert "PERSISTENCE RULE" in p
    assert "MAXIMUM of 3 attempts" in p
    assert "[RETRY LIMIT]" in p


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
    p = _prompt_src()
    assert "PRONUNCIATION TELEMETRY" in p
    assert "EXACT pronunciation number" in p
    assert "NEVER invent" in p
    # the dead `report_pronunciation_score` reference is gone
    assert "report_pronunciation_score" not in p


def test_step4_uses_real_telemetry_not_invented_feel():
    # Render the actual prompt (not source) so `\`-line-continuations are
    # collapsed — we assert on what the LLM really sees.
    import prompt_builder

    p = prompt_builder.build_system_prompt({"phrase": "Hi", "cefrLevel": "A1"}, "English")
    # Step 4 must NOT tell the model to invent a 70–95 communication "feel"
    assert "70–95" not in p and "70-95" not in p
    step4 = p[p.index("STEP 4 — REAL-LIFE ROLEPLAY"):p.index("STEP 5 — EXPANSION")]
    assert "PRONUNCIATION TELEMETRY" in step4
    assert "NEVER invent" in step4
