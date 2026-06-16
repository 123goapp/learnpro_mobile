"""Profile C — typeLearning=CUSTOM (user-created scenario).

Variant of B (scenario roleplay) với fallback khi tasks rỗng:
- If tasks present → behave like B
- If tasks empty → on-the-fly LLM gen 2-3 tasks from scenario, mark as ephemeral
"""

from __future__ import annotations

import json
import logging
from typing import Any

from openai import OpenAI

from profiles.scenario_roleplay import build_prompt as build_scenario_prompt

log = logging.getLogger("agent.profile.custom")


_TASK_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "tasks": {
            "type": "array",
            "minItems": 2,
            "maxItems": 3,
            "items": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "taskOrder": {"type": "integer"},
                    "title": {"type": "string"},
                    "content": {"type": "string"},
                    "example": {"type": "string"},
                },
                "required": ["taskOrder", "title", "content", "example"],
            },
        }
    },
    "required": ["tasks"],
}


def generate_ephemeral_tasks(
    scenario: str,
    role_ai: str,
    role_learner: str,
    *,
    openai_client: OpenAI,
    model: str = "gpt-4.1-mini",  # 2026-06-16: gpt-4o-mini → gpt-4.1-mini
) -> list[dict[str, Any]]:
    """LLM-generate 2-3 tasks for a CUSTOM scenario at runtime."""
    user_msg = (
        f"Scenario: {scenario}\n"
        f"AI role: {role_ai}\n"
        f"Learner role: {role_learner}\n\n"
        "Sinh 2-3 task English mà người học cần hoàn thành trong scenario này. "
        "Mỗi task có title, content (mô tả), example (câu English mẫu)."
    )
    resp = openai_client.chat.completions.create(
        model=model,
        temperature=0.5,
        messages=[
            {"role": "system", "content": "You design roleplay tasks for English practice."},
            {"role": "user", "content": user_msg},
        ],
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": "custom_tasks",
                "strict": True,
                "schema": _TASK_SCHEMA,
            },
        },
    )
    content = resp.choices[0].message.content or "{}"
    parsed = json.loads(content)
    tasks_out = parsed.get("tasks", [])
    log.info("Generated %d ephemeral tasks for CUSTOM roleplay", len(tasks_out))
    # Stamp ephemeral=true marker (task_id=0 means runtime-only)
    for t in tasks_out:
        t.setdefault("ephemeral", True)
    return tasks_out


def build_prompt(
    context: dict[str, Any],
    *,
    learner_name: str = "",
    openai_client: OpenAI | None = None,
) -> str:
    rp = context["roleplay"]
    if not rp.get("tasks") and openai_client is not None:
        log.info("CUSTOM roleplay %s has no tasks — generating ephemeral", rp.get("id"))
        ephemeral = generate_ephemeral_tasks(
            scenario=rp.get("scenario", ""),
            role_ai=rp.get("roleAI", ""),
            role_learner=rp.get("roleLearner", ""),
            openai_client=openai_client,
        )
        rp["tasks"] = [
            {
                "id": 0,
                "taskOrder": t["taskOrder"],
                "title": t["title"],
                "content": t["content"],
                "example": t["example"],
            }
            for t in ephemeral
        ]

    return build_scenario_prompt(context, learner_name=learner_name)
