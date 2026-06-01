"""Regression lock for the 2026-06-01 Whisper STT prompt-echo bug (RolePlay tab).

What happened:
  agent-roleplay USED to pass an instructional `prompt=` to OpenAI STT to
  bias transcription toward English roleplay vocab. Whisper treats the
  prompt as a SAMPLE corpus, not an instruction. During silence / background
  noise, the model echoes the prompt back as if the user said it → iOS
  chat shows a phantom user bubble, and the LLM replies to its own STT
  prompt.

Final fix (2026-06-01, locked by these tests):
  The STT `prompt=` argument was REMOVED entirely (Option B). With no
  corpus-bias text sent to Whisper there is nothing to echo, so the whole
  failure class disappears at the source. Consequences locked here:
  1. `agent_main.py` no longer passes `prompt=` to `openai.STT(...)`.
  2. `is_prompt_echo` is NO LONGER wired into the pipeline — matching live
     transcripts against an old prompt string would risk false-dropping a
     real learner. (The pure function still exists + is unit-tested below.)
  3. `stt_hallucination.is_likely_stt_hallucination(text)` still runs in
     `stt_node` + the `user_input_transcribed` observer to drop the static
     historical instructional phrases.
"""

from __future__ import annotations

from pathlib import Path

from stt_hallucination import is_likely_stt_hallucination, is_prompt_echo


AGENT_MAIN = (Path(__file__).resolve().parent.parent / "agent_main.py").read_text(
    encoding="utf-8"
)

# A realistic RolePlay STT bias prompt (mirrors agent_main's stt_prompt).
_STT_PROMPT = (
    "English conversation roleplay. The learner practices English. "
    "Scenario: Checking in at the airport counter. "
    "Keep the original language; do NOT translate."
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


# ── Dynamic prompt-echo (scenario text) — far-voice variant 2026-06-01 ─
#
# A person speaking far from the mic made Whisper echo long verbatim
# chunks of the prompt as a final transcript. The static pattern list
# can't catch the per-scenario text, so is_prompt_echo matches against
# the actual prompt.


def test_prompt_echo_drops_long_instructional_chunk():
    assert is_prompt_echo(
        "Checking in at the airport counter", _STT_PROMPT
    ) is True
    assert is_prompt_echo(
        "The learner practices English. Scenario: Checking in at the airport counter",
        _STT_PROMPT,
    ) is True


def test_prompt_echo_keeps_short_legit_speech():
    for ok in ("at the airport", "Checking in", "Hello"):
        assert is_prompt_echo(ok, _STT_PROMPT) is False, ok


def test_prompt_echo_keeps_unrelated_long_speech():
    assert is_prompt_echo(
        "I would like to book a window seat to Tokyo please", _STT_PROMPT
    ) is False


def test_prompt_echo_safe_without_prompt():
    assert is_prompt_echo("anything at all here", None) is False
    assert is_prompt_echo("", _STT_PROMPT) is False


# ── Wiring lock (source-level) ───────────────────────────────────────


def test_agent_main_imports_filter():
    assert "is_likely_stt_hallucination" in AGENT_MAIN


def test_agent_main_does_not_send_stt_prompt():
    """Option B (2026-06-01): the STT `prompt=` arg was removed entirely so
    Whisper has nothing to echo. If a future refactor re-adds it, the phantom
    user bubble / AI self-reply bug returns — so lock the prompt OUT.

    Scope the check to the `openai.STT(...)` constructor window (prose
    comments elsewhere legitimately mention the word `prompt`)."""
    assert "prompt=stt_prompt" not in AGENT_MAIN, (
        "STT prompt= was re-introduced — Whisper will echo it as a fake turn"
    )
    stt_idx = AGENT_MAIN.index("openai.STT(")
    stt_region = AGENT_MAIN[stt_idx : stt_idx + 700]
    assert "prompt=" not in stt_region, "no prompt= kwarg should be passed to STT"


def test_agent_main_does_not_wire_prompt_echo():
    """is_prompt_echo must NOT be wired into the live pipeline: with no prompt
    sent, comparing transcripts to a stale prompt string would false-drop real
    learner speech that happens to match it."""
    assert "is_prompt_echo(" not in AGENT_MAIN
    assert "_stt_prompt" not in AGENT_MAIN
    assert "stt_prompt =" not in AGENT_MAIN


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
