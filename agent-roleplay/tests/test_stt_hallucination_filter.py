"""Regression lock for the 2026-06-01 Whisper STT prompt-echo bug (RolePlay tab).

What happened:
  agent-roleplay passes an instructional `prompt=` to OpenAI STT to bias
  transcription toward English roleplay vocab. Whisper treats the prompt
  as a SAMPLE corpus, not an instruction. During silence / background
  noise, the model echoes the prompt back as if the user said it → iOS
  chat shows a phantom user bubble, and the LLM replies to its own STT
  prompt.

Fix (locked by these tests):
  1. `stt_hallucination.is_likely_stt_hallucination(text)` rejects any
     transcript containing the instructional prompt phrases.
  2. `agent_main.py` imports the filter AND calls it inside the
     `user_input_transcribed` handler before persisting / emitting.
"""

from __future__ import annotations

from pathlib import Path

from stt_hallucination import is_likely_stt_hallucination


AGENT_MAIN = (Path(__file__).resolve().parent.parent / "agent_main.py").read_text(
    encoding="utf-8"
)


# ── Filter behavior ──────────────────────────────────────────────────


def test_filter_drops_roleplay_stt_prompt_echo():
    """The exact static text of the RolePlay STT prompt must be flagged."""
    text = (
        "English conversation roleplay. The learner practices English. "
        "Scenario: At the airport. Keep the original language; do NOT translate."
    )
    assert is_likely_stt_hallucination(text) is True


def test_filter_drops_partial_echoes():
    assert is_likely_stt_hallucination("english conversation roleplay") is True
    assert is_likely_stt_hallucination("the learner practices english") is True
    assert is_likely_stt_hallucination("Keep the original language") is True
    assert is_likely_stt_hallucination("do NOT translate") is True


def test_filter_drops_empty_or_whitespace():
    assert is_likely_stt_hallucination("") is True
    assert is_likely_stt_hallucination("   ") is True


def test_filter_keeps_real_learner_speech():
    """Real utterances must pass through (no false positives)."""
    for ok in (
        "Hello, how are you?",
        "Tôi muốn học tiếng Anh",
        "I'd like to book a flight to Tokyo",
        "Xin chào",
        "Can I have a coffee please?",
    ):
        assert is_likely_stt_hallucination(ok) is False, ok


# ── Wiring lock (source-level) ───────────────────────────────────────


def test_agent_main_imports_filter():
    assert "from stt_hallucination import is_likely_stt_hallucination" in AGENT_MAIN


def test_agent_main_calls_filter_in_transcript_handler():
    """The handler must drop hallucinations before record_user_turn.

    Scope the check to the `_on_user_transcribed` handler — `record_user_turn`
    also appears in the keyboard handler earlier in the file, so a whole-file
    index would compare against the wrong call site.
    """
    assert "is_likely_stt_hallucination(text)" in AGENT_MAIN
    handler = AGENT_MAIN[AGENT_MAIN.index("def _on_user_transcribed") :]
    drop_idx = handler.index("is_likely_stt_hallucination(text)")
    persist_idx = handler.index("record_user_turn(text, current_task=active)")
    assert drop_idx < persist_idx, "filter must run before record_user_turn"


# ── stt_node chokepoint lock (the REAL fix: stops bubble + LLM reply) ─
#
# The observer handler above only blocks persistence. The phantom bubble
# + the LLM auto-reply both come from the AgentSession pipeline, upstream
# of that handler. The actual fix filters inside `stt_node`, the single
# point every transcript passes through before reaching the frontend or
# the LLM. These locks make sure that override stays wired.


def test_agent_subclasses_agent_with_stt_node_override():
    assert "class _FilteredAgent(Agent):" in AGENT_MAIN
    cls = AGENT_MAIN[AGENT_MAIN.index("class _FilteredAgent(Agent):") :]
    assert "async def stt_node(self" in cls
    # The override must consult the filter on transcript events.
    node = cls[cls.index("async def stt_node(self") :]
    assert "is_likely_stt_hallucination(" in node
    assert "Agent.default.stt_node(self" in node, "must delegate to default node"


def test_agent_instance_uses_filtered_subclass():
    """The entrypoint must instantiate _FilteredAgent, not bare Agent."""
    assert "agent = _FilteredAgent(" in AGENT_MAIN
    assert "    agent = Agent(" not in AGENT_MAIN, "must not use bare Agent()"
