"""Pre-generate curated content cho RolePlay loại B (typeLearning=ROLEPLAY).

For each roleplay:
- openingVariants: 3 câu opening AI có thể chọn ngẫu nhiên
- taskHints: per-task hint progressive
- successCriteria: keywords/intents để judge task done

Usage:
    DB_HOST=... OPENAI_API_KEY=... python -m scripts.pregen.gen_roleplay
"""

from __future__ import annotations

import logging
import sys
from typing import Any

from dotenv import load_dotenv

from .db import fetch_roleplays_typed, upsert_roleplay_curated
from .openai_client import generate_json

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
log = logging.getLogger("pregen.roleplay")


OPENING_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "variants": {
            "type": "array",
            "items": {"type": "string"},
            "minItems": 3,
            "maxItems": 3,
        }
    },
    "required": ["variants"],
}

HINTS_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "hints": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "taskOrder": {"type": "integer"},
                    "hints": {
                        "type": "array",
                        "items": {"type": "string"},
                        "minItems": 2,
                        "maxItems": 3,
                    },
                },
                "required": ["taskOrder", "hints"],
            },
        }
    },
    "required": ["hints"],
}

CRITERIA_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "criteria": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "taskOrder": {"type": "integer"},
                    "keywords": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "intents": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                },
                "required": ["taskOrder", "keywords", "intents"],
            },
        }
    },
    "required": ["criteria"],
}


def gen_openings(rp: dict[str, Any]) -> list[str]:
    user = (
        f"Scenario: {rp['scenario']}\n"
        f"AI persona: {rp['roleAI']}\n"
        f"Learner role: {rp['roleLearner']}\n"
        f"Existing opening: {rp.get('openingLine') or '(none)'}\n\n"
        "Soạn 3 câu opening English đa dạng (khác nhau về tone) mà AI có thể dùng để bắt đầu hội thoại."
    )
    out = generate_json(
        system="You craft natural opening lines for English roleplay practice.",
        user=user,
        schema_name="opening_variants",
        schema=OPENING_SCHEMA,
    )
    return out["variants"]


def gen_hints(rp: dict[str, Any]) -> dict[str, list[str]]:
    tasks = rp["tasks"]
    if not tasks:
        return {}
    task_text = "\n".join(
        f"- task {t['taskOrder']}: {t['title']} | {t['content']} | example: {t.get('example', '')}"
        for t in tasks
    )
    user = (
        f"Scenario: {rp['scenario']}\nAI: {rp['roleAI']}, Learner: {rp['roleLearner']}\n\n"
        f"Tasks:\n{task_text}\n\n"
        "Với mỗi task, soạn 2-3 hint progressive (mức 1 nhẹ, mức 3 đưa câu mẫu English) "
        "để AI gợi ý khi học viên bí. Hint mức 1-2 bằng tiếng Việt, mức 3 English."
    )
    out = generate_json(
        system="You craft progressive hints for roleplay practice.",
        user=user,
        schema_name="task_hints",
        schema=HINTS_SCHEMA,
    )
    return {str(h["taskOrder"]): h["hints"] for h in out["hints"]}


def gen_criteria(rp: dict[str, Any]) -> dict[str, dict[str, list[str]]]:
    tasks = rp["tasks"]
    if not tasks:
        return {}
    task_text = "\n".join(
        f"- task {t['taskOrder']}: {t['content']}" for t in tasks
    )
    user = (
        f"Scenario: {rp['scenario']}\n\nTasks:\n{task_text}\n\n"
        "Với mỗi task, list keyword tiếng Anh + intent (mô tả ngắn ý đồ user cần truyền đạt). "
        "AI dùng để judge task xong chưa."
    )
    out = generate_json(
        system="You define success criteria for roleplay tasks.",
        user=user,
        schema_name="success_criteria",
        schema=CRITERIA_SCHEMA,
    )
    return {
        str(c["taskOrder"]): {"keywords": c["keywords"], "intents": c["intents"]}
        for c in out["criteria"]
    }


def gen_all_for_roleplay(rp: dict[str, Any]) -> None:
    rp_id = rp["id"]
    log.info("Processing roleplay %s — %s", rp_id, rp.get("name"))
    try:
        openings = gen_openings(rp)
        hints = gen_hints(rp)
        criteria = gen_criteria(rp)
        upsert_roleplay_curated(
            roleplay_id=rp_id,
            task_hints=hints,
            opening_variants=openings,
            success_criteria=criteria,
        )
        log.info("  ✓ roleplay %s done", rp_id)
    except Exception as e:
        log.exception("  ✗ roleplay %s failed: %s", rp_id, e)


def main(argv: list[str] | None = None) -> int:
    only_id = None
    if argv and len(argv) > 1 and argv[1].isdigit():
        only_id = int(argv[1])

    roleplays = fetch_roleplays_typed("ROLEPLAY")
    log.info("Loaded %d ROLEPLAY-typed roleplays", len(roleplays))

    target = [r for r in roleplays if (only_id is None or r["id"] == only_id)]
    log.info("Targeting %d roleplays", len(target))

    for r in target:
        gen_all_for_roleplay(r)

    log.info("Done.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
