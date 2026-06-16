"""Per-utterance grammar + communication scorer.

Azure Pronunciation Assessment yields prosody/accuracy/fluency/completeness
for a single learner utterance, but NOT grammar or communication. Those two
components are normally only produced at SESSION-SUMMARY level (the LLM
`summaryFeedback` with grammar_score / comm_score). The inline score card the
iOS app shows after each spoken reply (Ngữ điệu = prosody, Ngữ pháp = grammar,
Giao tiếp = communication) therefore had EMPTY Grammar + Communication columns,
because the agent emitted `grammar_score=0, comm_score=0` per utterance.

This module adds a lightweight, best-effort LLM scorer that rates ONE learner
utterance on grammar and communication (0-100), so the inline card can show all
three components per turn. It is pure/synchronous (the caller runs it in a
thread) and NEVER raises — on any failure it returns `None` so the caller keeps
its previous safe behaviour (emit 0, which the FE then renders blank).
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass

log = logging.getLogger("utterance-eval")

_SYSTEM_PROMPT = (
    "You are an English-speaking coach scoring a SINGLE short learner "
    "utterance from a roleplay conversation. Rate it on two dimensions, each "
    "0-100:\n"
    "- grammar: grammatical correctness of the sentence (word order, tense, "
    "agreement, articles). Minor errors that don't block meaning ~70-85; "
    "fluent and correct ~90-100; broken/incomprehensible ~30-50.\n"
    "- communication: how effectively it conveys the intended meaning and "
    "fits the conversational context (relevance, clarity, completeness).\n"
    "Be encouraging: a simple but correct A1/A2 sentence still deserves a high "
    "score. Respond with ONLY a JSON object: "
    '{\"grammar\": <int>, \"communication\": <int>}.'
)


@dataclass
class UtteranceScores:
    grammar: int
    communication: int


def _clamp(value: object) -> int | None:
    try:
        v = int(round(float(value)))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return max(0, min(100, v))


def parse_scores(content: str) -> UtteranceScores | None:
    """Parse the LLM JSON reply into clamped scores. Returns None when the
    payload is missing either field or is unparseable."""
    if not content:
        return None
    text = content.strip()
    # Tolerate a ```json fenced block.
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
        text = text.strip()
    try:
        data = json.loads(text)
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict):
        return None
    grammar = _clamp(data.get("grammar"))
    comm = _clamp(data.get("communication"))
    if grammar is None or comm is None:
        return None
    return UtteranceScores(grammar=grammar, communication=comm)


def build_messages(recognized_text: str, scenario_context: str = "") -> list[dict]:
    user = f"Learner utterance: {recognized_text!r}"
    if scenario_context:
        user += f"\nConversation context: {scenario_context}"
    return [
        {"role": "system", "content": _SYSTEM_PROMPT},
        {"role": "user", "content": user},
    ]


def score_utterance(
    openai_client,
    recognized_text: str,
    *,
    model: str = "gpt-4.1-mini",  # 2026-06-16: gpt-4o-mini → gpt-4.1-mini
    scenario_context: str = "",
) -> UtteranceScores | None:
    """Best-effort: score one utterance for grammar + communication.

    Synchronous (run via asyncio.to_thread). NEVER raises — returns None on any
    error so the caller falls back to its prior behaviour.
    """
    text = (recognized_text or "").strip()
    if not text:
        return None
    try:
        resp = openai_client.chat.completions.create(
            model=model,
            temperature=0.0,
            max_tokens=40,
            messages=build_messages(text, scenario_context),
            response_format={"type": "json_object"},
        )
        content = resp.choices[0].message.content or ""
        return parse_scores(content)
    except Exception as e:  # noqa: BLE001
        log.warning("score_utterance failed: %s", e)
        return None
