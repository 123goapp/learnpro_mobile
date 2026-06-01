"""Regression lock for the 2026-06-01 Whisper STT prompt-echo bug (LearnPath Tab 1).

What happened:
  agent-learnpath USED to pass a bilingual `prompt=` to OpenAI STT to bias
  transcription toward the lesson's English vocab. Whisper treats the
  prompt as a SAMPLE corpus, not an instruction. During silence /
  background noise, the model echoes the prompt back as if the user
  said it → iOS chat shows a phantom user bubble, and the LLM replies
  to its own STT prompt ("Okay, mình sẽ giữ nguyên...").

Current fix (2026-06-01, Option 2 — locked by these tests):
  Option B (removing `prompt=` entirely) killed the echo but ALSO removed
  the language anchor, so gpt-4o-transcribe transliterated SHORT utterances
  into random scripts for both English and native speech. Option 2 sends a
  Whisper `prompt=` again, but as a NON-CONVERSATIONAL English VOCABULARY
  LIST — it anchors detection toward English (global learners' universal
  TARGET language) without re-introducing the echo bug. Consequences locked:
  1. `agent_main.py` passes `prompt=stt_prompt` to `openai.STT(...)`, where
     stt_prompt is a vocab list (NOT the old greeting/instruction phrase).
  2. `is_prompt_echo` IS wired into `stt_node` + the observer to drop
     Whisper's verbatim echo of that prompt. Safe because a learner never
     utters a comma-separated word list verbatim (min_words=6).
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

# A realistic LearnPath STT bias prompt (mirrors agent_main's stt_prompt).
_STT_PROMPT = (
    "This is a bilingual English lesson. The learner may speak Vietnamese or "
    "English. Lesson: Hello & Introduce Yourself. Target English vocab: Hello, "
    "My name is, Nice to meet you, I am from, How are you. Keep the original "
    "language; do NOT translate."
)


# ── Filter behavior ──────────────────────────────────────────────────


def test_filter_drops_learnpath_stt_prompt_echo():
    """The exact static text of the LearnPath STT prompt must be flagged."""
    text = (
        "This is a bilingual English lesson. The learner may speak Vietnamese "
        "or English. Lesson: Greetings. Target English vocab: hello, goodbye. "
        "Keep the original language; do NOT translate."
    )
    assert is_likely_stt_hallucination(text) is True


def test_filter_drops_partial_echoes():
    assert is_likely_stt_hallucination("this is a bilingual english lesson") is True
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
        "I go to school every day",
        "Xin chào",
        "My favorite food is pho",
    ):
        assert is_likely_stt_hallucination(ok) is False, ok


# ── Dynamic prompt-echo (vocab list) — the 2026-06-01 far-voice variant ─
#
# A person speaking far from the mic made Whisper echo the prompt's VOCAB
# LIST verbatim ("Hello, My name is, Nice to meet you, I am from, How are
# you") as a final transcript. The static pattern list can't catch it
# because the vocab is per-lesson, so is_prompt_echo matches against the
# actual prompt text.


def test_prompt_echo_drops_verbatim_vocab_list():
    """The exact far-voice bug transcript must be flagged as an echo."""
    echo = "Hello, My name is, Nice to meet you, I am from, How are you."
    assert is_prompt_echo(echo, _STT_PROMPT) is True


def test_prompt_echo_drops_long_instructional_chunk():
    assert is_prompt_echo(
        "The learner may speak Vietnamese or English", _STT_PROMPT
    ) is True


def test_prompt_echo_keeps_short_legit_speech_in_prompt():
    """Short utterances that happen to appear in the prompt must pass."""
    for ok in ("Hello", "Nice to meet you", "How are you", "I am from"):
        assert is_prompt_echo(ok, _STT_PROMPT) is False, ok


def test_prompt_echo_keeps_unrelated_long_speech():
    assert is_prompt_echo(
        "I really enjoyed walking in the park this morning", _STT_PROMPT
    ) is False


def test_prompt_echo_safe_without_prompt():
    assert is_prompt_echo("anything at all here", None) is False
    assert is_prompt_echo("", _STT_PROMPT) is False


# ── Wiring lock (source-level) ───────────────────────────────────────


def test_agent_main_imports_filter():
    assert "is_likely_stt_hallucination" in AGENT_MAIN


def test_agent_main_sends_english_anchor_prompt():
    """Option 2 (2026-06-01): the STT `prompt=` is an English VOCABULARY LIST
    that anchors language detection toward English (global learners' target
    language). Lock that prompt=stt_prompt IS passed to the constructor, and
    that the OLD echo-prone greeting/instruction prompt stays OUT."""
    assert "stt_prompt = (" in AGENT_MAIN, "English-anchor stt_prompt missing"
    assert "English conversation practice vocabulary" in AGENT_MAIN
    stt_idx = AGENT_MAIN.index("openai.STT(")
    stt_region = AGENT_MAIN[stt_idx : stt_idx + 900]
    assert "prompt=stt_prompt" in stt_region, "prompt= must be passed to STT"
    # The old echo-prone instructional prompt must NOT come back.
    assert "Keep the original language; do NOT translate" not in AGENT_MAIN


def test_agent_main_wires_prompt_echo():
    """Option 2: is_prompt_echo IS wired into the live pipeline to drop
    Whisper's verbatim echo of the English-anchor vocab prompt. Safe because
    a learner never utters a comma-separated word list verbatim (min_words=6)."""
    assert "is_prompt_echo(" in AGENT_MAIN
    assert "_stt_prompt" in AGENT_MAIN
    assert "stt_prompt = (" in AGENT_MAIN


def test_agent_main_calls_filter_in_transcript_handler():
    """The handler must drop hallucinations before record_user_turn.

    Scope the check to the `_on_user_transcribed` handler — `record_user_turn`
    also appears in the keyboard handler earlier in the file, so a whole-file
    index would compare against the wrong call site.
    """
    assert "is_likely_stt_hallucination(text)" in AGENT_MAIN
    handler = AGENT_MAIN[AGENT_MAIN.index("def _on_user_transcribed") :]
    drop_idx = handler.index("is_likely_stt_hallucination(text)")
    persist_idx = handler.index("record_user_turn(text)")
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
    assert "is_prompt_echo(" in node, "is_prompt_echo must be wired in stt_node"
    assert "Agent.default.stt_node(self" in node, "must delegate to default node"


def test_agent_instance_uses_filtered_subclass():
    """The entrypoint must instantiate _FilteredAgent, not bare Agent."""
    assert "agent = _FilteredAgent(" in AGENT_MAIN
    assert "    agent = Agent(" not in AGENT_MAIN, "must not use bare Agent()"
