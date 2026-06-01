"""Lesson state machine — ported from linaoi-demo, adapted to production stepType.

Demo step name  →  Production stepType (emitted in lesson.progress)
─────────────────────────────────────────────────────────────────
lesson_intro    →  greeting           (not scoreable)
warmup          →  greeting           (not scoreable)
vocab_loop      →  vocabulary         (scoreable)
grammar         →  grammar            (scoreable)
fill_blank      →  blank              (scoreable)
summary         →  conversation       (not scoreable)

The state machine uses the DEMO step names internally; production stepType
is the OUTBOUND value emitted to `lesson.progress` event and DB.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class StepType(str, Enum):
    """Internal (demo) step names."""

    LESSON_INTRO = "lesson_intro"
    WARMUP = "warmup"
    VOCAB_LOOP = "vocab_loop"
    GRAMMAR = "grammar"
    FILL_BLANK = "fill_blank"
    SUMMARY = "summary"


STEP_ORDER: list[StepType] = list(StepType)


# Mapping internal step → production stepType (the value FE/backend understand)
PROD_STEP_TYPE: dict[StepType, str] = {
    StepType.LESSON_INTRO: "greeting",
    StepType.WARMUP: "greeting",
    StepType.VOCAB_LOOP: "vocabulary",
    StepType.GRAMMAR: "grammar",
    StepType.FILL_BLANK: "blank",
    StepType.SUMMARY: "conversation",
}


# Production stepTypes that the backend's /evaluation/learning endpoint accepts.
# Only emit progressId when current step's stepType ∈ this set.
SCOREABLE_STEP_TYPES: set[str] = {"vocabulary", "grammar", "blank"}


@dataclass
class LessonState:
    lesson_id: int
    user_progress_history_id: int | None = None  # FK on user_progress_history.id

    current_step: StepType = StepType.LESSON_INTRO
    current_vocab_index: int = 0
    current_fill_blank_index: int = 0

    total_vocab: int = 5
    total_fill_blanks: int = 3

    completed_steps: list[str] = field(default_factory=list)
    skipped_steps: list[str] = field(default_factory=list)

    # attempt log: {"vocab": [{correct, first_attempt}, ...], "fill_blank": [...]}
    attempt_log: dict[str, list[dict[str, Any]]] = field(
        default_factory=lambda: {"vocab": [], "fill_blank": []}
    )

    is_finished: bool = False

    # --- Step progress (1-based) for lesson.progress event ---

    @property
    def production_step_type(self) -> str:
        return PROD_STEP_TYPE[self.current_step]

    @property
    def is_scoreable(self) -> bool:
        return self.production_step_type in SCOREABLE_STEP_TYPES

    @property
    def completed_step_count(self) -> int:
        """Số 'logical step' đã xong (cho progress bar).

        When `is_finished=True` the current step (summary) is itself done,
        so we report `total_step_count` (100% on the iOS progress bar).
        Otherwise we count only the steps BEFORE current_step plus any
        in-progress sub-items (vocab / fill_blank index).
        """
        if self.is_finished:
            return self.total_step_count
        idx = STEP_ORDER.index(self.current_step)
        # vocab + fill_blank có sub-items
        bonus = 0
        if self.current_step == StepType.VOCAB_LOOP:
            bonus = self.current_vocab_index
        elif self.current_step == StepType.FILL_BLANK:
            bonus = self.current_fill_blank_index
        # đếm step trước đó
        base = 0
        for s in STEP_ORDER[:idx]:
            if s == StepType.VOCAB_LOOP:
                base += self.total_vocab
            elif s == StepType.FILL_BLANK:
                base += self.total_fill_blanks
            else:
                base += 1
        return base + bonus

    @property
    def total_step_count(self) -> int:
        total = 0
        for s in STEP_ORDER:
            if s == StepType.VOCAB_LOOP:
                total += self.total_vocab
            elif s == StepType.FILL_BLANK:
                total += self.total_fill_blanks
            else:
                total += 1
        return total

    @property
    def percent(self) -> float:
        total = self.total_step_count
        if total == 0:
            return 0.0
        return round(self.completed_step_count / total * 100, 1)

    # --- Advancement ---

    def advance_step(self) -> str:
        """Move to next step or next sub-item. Returns label."""
        if self.current_step == StepType.VOCAB_LOOP:
            if self.current_vocab_index < self.total_vocab - 1:
                self.current_vocab_index += 1
                return f"vocab_loop:{self.current_vocab_index}"

        if self.current_step == StepType.FILL_BLANK:
            if self.current_fill_blank_index < self.total_fill_blanks - 1:
                self.current_fill_blank_index += 1
                return f"fill_blank:{self.current_fill_blank_index}"

        self.completed_steps.append(self.current_step.value)
        idx = STEP_ORDER.index(self.current_step)
        if idx < len(STEP_ORDER) - 1:
            self.current_step = STEP_ORDER[idx + 1]
            if self.current_step == StepType.VOCAB_LOOP:
                self.current_vocab_index = 0
            if self.current_step == StepType.FILL_BLANK:
                self.current_fill_blank_index = 0
            return self.current_step.value
        self.is_finished = True
        return "finished"

    def skip_current(self) -> str:
        key = (
            f"{self.current_step.value}:{self.current_vocab_index}"
            if self.current_step == StepType.VOCAB_LOOP
            else f"{self.current_step.value}:{self.current_fill_blank_index}"
            if self.current_step == StepType.FILL_BLANK
            else self.current_step.value
        )
        self.skipped_steps.append(key)
        return self.advance_step()

    # --- Serialization for resume ---

    def to_dict(self) -> dict[str, Any]:
        return {
            "lesson_id": self.lesson_id,
            "user_progress_history_id": self.user_progress_history_id,
            "current_step": self.current_step.value,
            "current_vocab_index": self.current_vocab_index,
            "current_fill_blank_index": self.current_fill_blank_index,
            "total_vocab": self.total_vocab,
            "total_fill_blanks": self.total_fill_blanks,
            "completed_steps": self.completed_steps,
            "skipped_steps": self.skipped_steps,
            "attempt_log": self.attempt_log,
            "is_finished": self.is_finished,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> LessonState:
        return cls(
            lesson_id=data["lesson_id"],
            user_progress_history_id=data.get("user_progress_history_id"),
            current_step=StepType(data.get("current_step", StepType.LESSON_INTRO.value)),
            current_vocab_index=data.get("current_vocab_index", 0),
            current_fill_blank_index=data.get("current_fill_blank_index", 0),
            total_vocab=data.get("total_vocab", 5),
            total_fill_blanks=data.get("total_fill_blanks", 3),
            completed_steps=data.get("completed_steps", []),
            skipped_steps=data.get("skipped_steps", []),
            attempt_log=data.get("attempt_log", {"vocab": [], "fill_blank": []}),
            is_finished=data.get("is_finished", False),
        )


# Tools the LLM can call
AGENT_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "advance_to_next_step",
            "description": (
                "Move to the next step or next item within the current step. "
                "Call BEFORE speaking the next step's content."
            ),
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "skip_current_item",
            "description": (
                "Skip the current vocab item or fill-blank question. "
                "Only call after confirming with learner."
            ),
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "record_attempt",
            "description": (
                "Record a learner's attempt at a vocab or fill_blank item. "
                "Call after evaluating each answer for scoring."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "enum": ["vocab", "fill_blank"],
                    },
                    "correct": {"type": "boolean"},
                    "first_attempt": {"type": "boolean"},
                },
                "required": ["category", "correct", "first_attempt"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "end_lesson",
            "description": "End the lesson session. Call after summary step.",
            "parameters": {
                "type": "object",
                "properties": {
                    "ai_summary": {
                        "type": "string",
                        "description": "Short 1-2 sentence native-language feedback.",
                    },
                },
                "required": [],
            },
        },
    },
]
