"""Pre-generate curated content cho Tab 1 Learning lessons.

For each lesson:
- warmupScript: opening line + 2-3 prompts dẫn vào bài
- fillBlankQuestions: 3 câu fill-blank dựa trên vocab + grammar
- vocabTeachingNotes: hint dạy từng vocab (cách nói, ví dụ)
- grammarExamplesExtended: 2-3 ví dụ thêm cho mỗi grammar point

Usage:
    DB_HOST=... OPENAI_API_KEY=... python -m scripts.pregen.gen_learning
"""

from __future__ import annotations

import logging
import sys
from typing import Any

from dotenv import load_dotenv

from .db import fetch_all_lessons, upsert_learning_curated
from .openai_client import generate_json

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
log = logging.getLogger("pregen.learning")


WARMUP_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "opening": {"type": "string", "description": "Câu mở đầu warmup, tiếng mẹ đẻ"},
        "prompts": {
            "type": "array",
            "items": {"type": "string"},
            "minItems": 2,
            "maxItems": 3,
        },
    },
    "required": ["opening", "prompts"],
}

FILL_BLANK_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "questions": {
            "type": "array",
            "minItems": 3,
            "maxItems": 3,
            "items": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "sentence": {"type": "string", "description": "English sentence with ___"},
                    "blank": {"type": "string", "description": "Correct answer for the blank"},
                    "choices": {
                        "type": "array",
                        "items": {"type": "string"},
                        "minItems": 3,
                        "maxItems": 4,
                    },
                    "correctIdx": {"type": "integer", "minimum": 0, "maximum": 3},
                },
                "required": ["sentence", "blank", "choices", "correctIdx"],
            },
        }
    },
    "required": ["questions"],
}

VOCAB_NOTES_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "notes": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "wordId": {"type": "integer"},
                    "note": {"type": "string", "description": "Ngắn (1-2 câu) tiếng mẹ đẻ"},
                    "exampleSentence": {"type": "string", "description": "English example"},
                },
                "required": ["wordId", "note", "exampleSentence"],
            },
        }
    },
    "required": ["notes"],
}

GRAMMAR_EXT_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "examples": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "grammarPointId": {"type": "integer"},
                    "examples": {
                        "type": "array",
                        "items": {"type": "string"},
                        "minItems": 2,
                        "maxItems": 3,
                    },
                },
                "required": ["grammarPointId", "examples"],
            },
        }
    },
    "required": ["examples"],
}


def gen_warmup(lesson: dict[str, Any]) -> dict[str, Any]:
    vocab = ", ".join(
        w["text"]
        for c in lesson["contents"]
        for w in c.get("words", [])
    )[:200]
    grammar = "; ".join(
        g["grammarPoint"]
        for c in lesson["contents"]
        for g in c.get("grammarPoints", [])
    )[:200]
    user = (
        f"Lesson '{lesson['title']}' (level {lesson['level']}).\n"
        f"Vocab: {vocab or 'n/a'}\n"
        f"Grammar: {grammar or 'n/a'}\n\n"
        "Soạn câu mở đầu warmup ngắn gọn (tiếng Việt) và 2-3 prompt dẫn dắt."
    )
    return generate_json(
        system="Bạn là AI tutor dạy tiếng Anh cho học viên Việt. Dạy chính bằng tiếng Việt, target content bằng English.",
        user=user,
        schema_name="warmup_script",
        schema=WARMUP_SCHEMA,
    )


def gen_fill_blank(lesson: dict[str, Any]) -> list[dict[str, Any]]:
    vocab_lines = []
    for c in lesson["contents"]:
        for w in c.get("words", []):
            vocab_lines.append(f"- {w['text']} ({w.get('meaning', '')})")
    grammar_lines = []
    for c in lesson["contents"]:
        for g in c.get("grammarPoints", []):
            grammar_lines.append(f"- {g['grammarPoint']}: {g.get('example', '')}")
    user = (
        f"Lesson '{lesson['title']}' level {lesson['level']}.\n\n"
        "VOCAB:\n" + "\n".join(vocab_lines or ["(none)"]) + "\n\n"
        "GRAMMAR:\n" + "\n".join(grammar_lines or ["(none)"]) + "\n\n"
        "Sinh đúng 3 câu fill-blank tiếng Anh, mỗi câu có 1 chỗ trống ___. "
        "Choices có 3-4 phương án, correctIdx index của đáp án đúng."
    )
    out = generate_json(
        system="You craft fill-blank exercises that test exactly the lesson's vocab/grammar.",
        user=user,
        schema_name="fill_blank",
        schema=FILL_BLANK_SCHEMA,
    )
    return out["questions"]


def gen_vocab_notes(lesson: dict[str, Any]) -> dict[str, Any]:
    words = [
        {"wordId": w["wordId"], "text": w["text"], "meaning": w.get("meaning", "")}
        for c in lesson["contents"]
        for w in c.get("words", [])
    ]
    if not words:
        return {}
    user = (
        f"Lesson '{lesson['title']}'. Vocab list:\n"
        + "\n".join(f"- id={w['wordId']} | {w['text']} | nghĩa: {w['meaning']}" for w in words)
        + "\n\nVới mỗi từ, viết 1 note ngắn tiếng Việt (cách dùng) + 1 câu English ví dụ."
    )
    out = generate_json(
        system="Bạn là giáo viên tiếng Anh giải thích cho học viên Việt.",
        user=user,
        schema_name="vocab_notes",
        schema=VOCAB_NOTES_SCHEMA,
    )
    return {str(n["wordId"]): {"note": n["note"], "exampleSentence": n["exampleSentence"]} for n in out["notes"]}


def gen_grammar_ext(lesson: dict[str, Any]) -> dict[str, list[str]]:
    grammars = [
        {"id": g["grammarPointId"], "grammarPoint": g["grammarPoint"], "example": g.get("example", "")}
        for c in lesson["contents"]
        for g in c.get("grammarPoints", [])
    ]
    if not grammars:
        return {}
    user = (
        f"Lesson '{lesson['title']}'. Grammar points:\n"
        + "\n".join(f"- id={g['id']} | {g['grammarPoint']} | sample: {g['example']}" for g in grammars)
        + "\n\nVới mỗi grammar point, viết 2-3 câu ví dụ English (đơn giản, đời thường)."
    )
    out = generate_json(
        system="You produce concise example sentences for English grammar points.",
        user=user,
        schema_name="grammar_ext",
        schema=GRAMMAR_EXT_SCHEMA,
    )
    return {str(e["grammarPointId"]): e["examples"] for e in out["examples"]}


def gen_all_for_lesson(lesson: dict[str, Any]) -> None:
    lesson_id = lesson["lessonId"]
    log.info("Processing lesson %s — %s (level %s)", lesson_id, lesson["title"], lesson["level"])
    try:
        warmup = gen_warmup(lesson)
        fill_blank = gen_fill_blank(lesson)
        vocab_notes = gen_vocab_notes(lesson)
        grammar_ext = gen_grammar_ext(lesson)
        upsert_learning_curated(
            lesson_id=lesson_id,
            fill_blank=fill_blank,
            warmup=warmup,
            vocab_notes=vocab_notes,
            grammar_ext=grammar_ext,
        )
        log.info("  ✓ lesson %s done", lesson_id)
    except Exception as e:
        log.exception("  ✗ lesson %s failed: %s", lesson_id, e)


def main(argv: list[str] | None = None) -> int:
    only_lesson = None
    if argv and len(argv) > 1 and argv[1].isdigit():
        only_lesson = int(argv[1])

    lessons = fetch_all_lessons()
    log.info("Loaded %d lessons", len(lessons))

    target = [l for l in lessons if (only_lesson is None or l["lessonId"] == only_lesson)]
    log.info("Targeting %d lessons", len(target))

    for l in target:
        gen_all_for_lesson(l)

    log.info("Done.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
