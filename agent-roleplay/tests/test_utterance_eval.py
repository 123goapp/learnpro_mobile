"""Per-utterance grammar + communication scorer regression.

Bug: the inline score card after each spoken roleplay reply showed prosody
(Ngữ điệu) but left Grammar (Ngữ pháp) + Communication (Giao tiếp) blank,
because `_assess_and_broadcast` emitted `grammar_score=0, comm_score=0`.
These tests lock (1) the pure scorer behaviour and (2) that agent_main wires
the scorer into the emit call instead of hardcoding zeros.
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from utterance_eval import (
    UtteranceScores,
    build_messages,
    parse_scores,
    score_utterance,
)

AGENT_MAIN = Path(__file__).resolve().parent.parent / "agent_main.py"


def _fake_client(content: str) -> MagicMock:
    client = MagicMock()
    msg = SimpleNamespace(content=content)
    choice = SimpleNamespace(message=msg)
    client.chat.completions.create.return_value = SimpleNamespace(choices=[choice])
    return client


def test_parse_scores_clean_json():
    s = parse_scores('{"grammar": 88, "communication": 92}')
    assert s == UtteranceScores(grammar=88, communication=92)


def test_parse_scores_clamps_out_of_range():
    s = parse_scores('{"grammar": 130, "communication": -5}')
    assert s.grammar == 100
    assert s.communication == 0


def test_parse_scores_tolerates_fenced_block():
    s = parse_scores('```json\n{"grammar": 70, "communication": 75}\n```')
    assert s.grammar == 70
    assert s.communication == 75


def test_parse_scores_missing_field_returns_none():
    assert parse_scores('{"grammar": 80}') is None


def test_parse_scores_garbage_returns_none():
    assert parse_scores("not json at all") is None
    assert parse_scores("") is None


def test_build_messages_includes_utterance_and_context():
    msgs = build_messages("My name is Mark", scenario_context="Introduce yourself")
    assert msgs[0]["role"] == "system"
    assert "grammar" in msgs[0]["content"]
    assert "My name is Mark" in msgs[1]["content"]
    assert "Introduce yourself" in msgs[1]["content"]


def test_score_utterance_returns_scores():
    client = _fake_client('{"grammar": 85, "communication": 90}')
    s = score_utterance(client, "I am from Vietnam")
    assert s.grammar == 85
    assert s.communication == 90
    client.chat.completions.create.assert_called()


def test_score_utterance_empty_text_skips_model():
    client = _fake_client('{"grammar": 85, "communication": 90}')
    assert score_utterance(client, "   ") is None
    client.chat.completions.create.assert_not_called()


def test_score_utterance_swallows_model_error():
    client = MagicMock()
    client.chat.completions.create.side_effect = RuntimeError("boom")
    assert score_utterance(client, "Hello there") is None


def test_score_utterance_uses_json_object_format():
    client = _fake_client('{"grammar": 80, "communication": 80}')
    score_utterance(client, "Nice to meet you")
    kwargs = client.chat.completions.create.call_args.kwargs
    assert kwargs["response_format"] == {"type": "json_object"}


# ── Wiring locks: agent_main no longer hardcodes zeros ───────────────────

def test_agent_main_imports_and_calls_score_utterance():
    src = AGENT_MAIN.read_text()
    assert "from utterance_eval import score_utterance" in src
    assert "score_utterance" in src


def test_agent_main_passes_computed_grammar_comm_to_emit():
    src = AGENT_MAIN.read_text()
    # The emit call now uses variables, NOT the literal zeros that caused the
    # blank columns.
    assert "grammar_score=grammar_score" in src
    assert "comm_score=comm_score" in src
