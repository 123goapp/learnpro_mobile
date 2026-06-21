"""RolePlay session state machine — ported from linaoi-roleplay.

Supports 3 profiles via `roleplay.typeLearning`:
- LEARNING: coach scaffold, gắn với lesson_bundle parent
- ROLEPLAY: 3-task open-ended scenario (curated)
- CUSTOM:   user-defined scenario; tasks có thể rỗng → on-the-fly gen

State is serialized to history_roleplay_livekit.agentState for resume.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class RoleplayProfileType(str, Enum):
    LEARNING = "LEARNING"
    ROLEPLAY = "ROLEPLAY"
    CUSTOM = "CUSTOM"


@dataclass
class TaskState:
    task_order: int
    task_id: int  # DB id
    title: str
    content: str
    example: str = ""
    completed: bool = False
    completed_at: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "task_order": self.task_order,
            "task_id": self.task_id,
            "title": self.title,
            "content": self.content,
            "example": self.example,
            "completed": self.completed,
            "completed_at": self.completed_at,
        }


@dataclass
class RoleplayState:
    roleplay_id: int
    profile: RoleplayProfileType
    scenario_name: str
    ai_persona: str
    user_role: str
    context: str
    opening_line: str
    duration_min: int = 5
    tasks: list[TaskState] = field(default_factory=list)
    turn_count: int = 0
    started_at: float = field(default_factory=time.time)
    is_finished: bool = False
    history_roleplay_id: int | None = None  # FK on history_roleplay_livekit.id

    @property
    def elapsed_seconds(self) -> float:
        return time.time() - self.started_at

    @property
    def time_remaining_seconds(self) -> float:
        return max(0.0, self.duration_min * 60 - self.elapsed_seconds)

    @property
    def is_time_up(self) -> bool:
        return self.elapsed_seconds >= self.duration_min * 60

    @property
    def completed_task_orders(self) -> list[int]:
        # Sorted by task_order ASC so iOS progress chips fill in deterministic
        # left-to-right order regardless of which task finished first.
        return [t.task_order for t in self.tasks if t.completed]

    @property
    def completed_task_count(self) -> int:
        return sum(1 for t in self.tasks if t.completed)

    @property
    def all_tasks_completed(self) -> bool:
        return bool(self.tasks) and all(t.completed for t in self.tasks)

    @property
    def completion_percentage(self) -> int:
        if not self.tasks:
            return 0
        return int(round(len(self.completed_task_orders) / len(self.tasks) * 100))

    def mark_task_completed(self, task_order: int) -> bool:
        for t in self.tasks:
            if t.task_order == task_order and not t.completed:
                t.completed = True
                t.completed_at = time.time()
                return True
        return False

    def to_dict(self) -> dict[str, Any]:
        return {
            "roleplay_id": self.roleplay_id,
            "profile": self.profile.value,
            "scenario_name": self.scenario_name,
            "ai_persona": self.ai_persona,
            "user_role": self.user_role,
            "context": self.context,
            "opening_line": self.opening_line,
            "duration_min": self.duration_min,
            "tasks": [t.to_dict() for t in self.tasks],
            "turn_count": self.turn_count,
            "started_at": self.started_at,
            "is_finished": self.is_finished,
            "history_roleplay_id": self.history_roleplay_id,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> RoleplayState:
        return cls(
            roleplay_id=data["roleplay_id"],
            profile=RoleplayProfileType(data["profile"]),
            scenario_name=data.get("scenario_name", ""),
            ai_persona=data.get("ai_persona", ""),
            user_role=data.get("user_role", ""),
            context=data.get("context", ""),
            opening_line=data.get("opening_line", ""),
            duration_min=data.get("duration_min", 5),
            tasks=[
                TaskState(
                    task_order=t["task_order"],
                    task_id=t.get("task_id", 0),
                    title=t.get("title", ""),
                    content=t.get("content", ""),
                    example=t.get("example", ""),
                    completed=t.get("completed", False),
                    completed_at=t.get("completed_at", 0.0),
                )
                for t in data.get("tasks", [])
            ],
            turn_count=data.get("turn_count", 0),
            # Bug 2026-06-20 (RolePlay re-entry kẹt): started_at + is_finished là
            # cờ RUNTIME của TỪNG phiên, KHÔNG phải tiến trình bền. Khôi phục từ
            # phiên trước làm vỡ resume bài đang dở:
            #   • started_at cũ → time_remaining_seconds=0 → guard "chặn end sớm
            #     khi time>60s" của end_roleplay TẮT → AI vừa định wrap-up là end
            #     luôn ở cs=false (vào lại không học tiếp được).
            #   • is_finished=True → _time_watcher (while not is_finished) chết →
            #     re-entry mất luôn auto wrap-up khi hết giờ.
            # Reset cả 2 → mỗi lần resume có cửa sổ thời gian MỚI; tiến trình bền
            # (task đã hoàn thành trong `tasks`) vẫn giữ nguyên.
            started_at=time.time(),
            is_finished=False,
            history_roleplay_id=data.get("history_roleplay_id"),
        )


# Tools the LLM calls
AGENT_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "check_tasks",
            "description": (
                "After each learner turn, decide which task orders are now completed. "
                "Pass full list of completed task_orders (1-based)."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "completed_task_orders": {
                        "type": "array",
                        "items": {"type": "integer"},
                    },
                    "reasoning": {"type": "string"},
                },
                "required": ["completed_task_orders"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "end_roleplay",
            "description": (
                "End the roleplay session. Speak goodbye BEFORE calling this. "
                "Provide highlights, errors_json, suggestions, scores."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "highlights": {"type": "string"},
                    "errors_json": {"type": "string"},
                    "suggestions": {"type": "string"},
                    "comm_score": {"type": "integer"},
                    "grammar_score": {"type": "integer"},
                    "vocab_score": {"type": "integer"},
                },
                "required": ["comm_score"],
            },
        },
    },
]
