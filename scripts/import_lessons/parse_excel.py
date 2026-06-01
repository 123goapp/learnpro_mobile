"""Parse 6 LearnPath Catalog Excel files into normalized lesson dicts.

Excel header layout (54 cols, 0-based):
  0  Lesson ID            (e.g. "A1-U1-L1")
  1  Cấp                  (A1..C2)
  2  Unit#                (float)
  3  Tên Unit (EN)        (string)
  4  Lesson#              (float)
  5  Icon                 (emoji)
  6  Tên Lesson (EN)
  7  Lesson Description
  8  Goals áp dụng        ("G1, G2, ...")
  9  Thời gian (phút)
  10 Action 1 greeting    (bool)
  11 Action 2 greeting    (bool)
  12 Greeting             (text)
  13..32  5 × (Action 1..3 vocab N, Từ vựng N)   -- vocab text at col 16,20,24,28,32
  33 Action 1 ngữ pháp
  34 Action 2 ngữ pháp
  35 Điểm ngữ pháp
  36 Câu ví dụ ngữ pháp
  37 Action 1 Fill-blank 1
  38 Fill-blank 1
  39 Action 1 Fill-blank 2
  40 Fill-blank 2
  41 Action 1 Fill-blank 3
  42 Fill-blank 3
  43 Luyện nói 1
  44 Luyện nói 2
  45 Luyện nói 3
  46 Tình huống Tab3
  47 Role AI
  48 Role Learner
  49 Task 1
  50 Task 1 Ví dụ
  51 Task 2
  52 Task 2 Ví dụ
  53 Task 3
  54 Task 3 Ví dụ
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from openpyxl import load_workbook


LEVEL_FILES = {
    "A1": "LINAOI_A1_LearningPath_Catalog_v2.xlsx",
    "A2": "LINAOI_A2_LearningPath_Catalog_v2.xlsx",
    "B1": "LINAOI_B1_LearningPath_Catalog_V2.xlsx",
    "B2": "LINAOI_B2_LearningPath_Catalog_V2.xlsx",
    "C1": "LINAOI_C1_LearningPath_Catalog_V2.xlsx",
    "C2": "LINAOI_C2_LearningPath_Catalog_V2.xlsx",
}

# Column indices
COL_LESSON_ID = 0
COL_LEVEL = 1
COL_UNIT_NUM = 2
COL_UNIT_TITLE = 3
COL_LESSON_NUM = 4
COL_ICON = 5
COL_LESSON_TITLE = 6
COL_LESSON_DESC = 7
COL_GOALS = 8
COL_DURATION = 9
COL_GREETING_TEXT = 12
COL_VOCAB_BASES = [16, 20, 24, 28, 32]
COL_GRAMMAR_POINT = 35
COL_GRAMMAR_EXAMPLE = 36
COL_FB_SENTENCES = [38, 40, 42]
COL_SPEAK_SENTENCES = [43, 44, 45]
COL_RP_SCENARIO = 46
COL_RP_ROLE_AI = 47
COL_RP_ROLE_LEARNER = 48
COL_RP_TASKS = [(49, 50), (51, 52), (53, 54)]


# Pattern: "Some sentence ___ rest. (choice1 / choice2 / choice3)"
FB_PATTERN = re.compile(r"^(.*?)\(([^)]+)\)\s*$", re.DOTALL)


@dataclass
class FillBlank:
    sentence: str          # "I ___ a student."
    choices: list[str]     # ["am", "is", "are"]
    blank: str = ""        # answer; filled later by inference


@dataclass
class RoleplayTask:
    title: str
    example: str


@dataclass
class LessonRow:
    code: str              # "A1-U1-L1"
    level: str             # "A1"
    unit_order: int
    unit_title: str
    lesson_order: int
    icon: str
    lesson_title: str
    description: str
    goals: str
    duration_min: int
    greeting: str
    vocab: list[str]                # 5 items
    grammar_point: str
    grammar_example: str
    fill_blanks: list[FillBlank]    # 3 items
    speak_sentences: list[str]      # 3 items
    rp_scenario: str
    rp_role_ai: str
    rp_role_learner: str
    rp_tasks: list[RoleplayTask]    # 3 items

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        return d


def _s(v: Any) -> str:
    if v is None:
        return ""
    return str(v).strip()


def _i(v: Any, default: int = 0) -> int:
    if v is None or v == "":
        return default
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return default


def parse_fill_blank(text: str) -> FillBlank | None:
    """Parse 'She ___ my teacher. (am / is / are)' →
    FillBlank(sentence='She ___ my teacher.', choices=['am','is','are'])."""
    if not text:
        return None
    m = FB_PATTERN.match(text.strip())
    if not m:
        # No parenthesized choices — degrade gracefully (single-choice).
        return FillBlank(sentence=text.strip(), choices=[], blank="")
    sentence = m.group(1).strip()
    choices_str = m.group(2).strip()
    # Split on "/" or ","
    choices = [c.strip() for c in re.split(r"\s*[/,]\s*", choices_str) if c.strip()]
    return FillBlank(sentence=sentence, choices=choices, blank="")


def _parse_row(row: tuple[Any, ...], level: str) -> LessonRow | None:
    if not row or not row[COL_LESSON_ID]:
        return None
    lesson_id = _s(row[COL_LESSON_ID])
    if not lesson_id.startswith(level):
        return None

    vocab = [_s(row[i]) for i in COL_VOCAB_BASES]
    vocab = [v for v in vocab if v]  # drop empty

    fbs_raw = [_s(row[i]) for i in COL_FB_SENTENCES]
    fbs: list[FillBlank] = []
    for fb_text in fbs_raw:
        fb = parse_fill_blank(fb_text) if fb_text else None
        if fb:
            fbs.append(fb)

    speaks = [_s(row[i]) for i in COL_SPEAK_SENTENCES]
    speaks = [s for s in speaks if s]

    tasks: list[RoleplayTask] = []
    for ti, ei in COL_RP_TASKS:
        t = _s(row[ti])
        e = _s(row[ei])
        if t or e:
            tasks.append(RoleplayTask(title=t, example=e))

    return LessonRow(
        code=lesson_id,
        level=level,
        unit_order=_i(row[COL_UNIT_NUM]),
        unit_title=_s(row[COL_UNIT_TITLE]),
        lesson_order=_i(row[COL_LESSON_NUM]),
        icon=_s(row[COL_ICON]),
        lesson_title=_s(row[COL_LESSON_TITLE]),
        description=_s(row[COL_LESSON_DESC]),
        goals=_s(row[COL_GOALS]),
        duration_min=_i(row[COL_DURATION], 5),
        greeting=_s(row[COL_GREETING_TEXT]),
        vocab=vocab,
        grammar_point=_s(row[COL_GRAMMAR_POINT]),
        grammar_example=_s(row[COL_GRAMMAR_EXAMPLE]),
        fill_blanks=fbs,
        speak_sentences=speaks,
        rp_scenario=_s(row[COL_RP_SCENARIO]),
        rp_role_ai=_s(row[COL_RP_ROLE_AI]),
        rp_role_learner=_s(row[COL_RP_ROLE_LEARNER]),
        rp_tasks=tasks,
    )


def parse_all(catalog_dir: Path) -> list[LessonRow]:
    """Parse all 6 Excel files in `catalog_dir`. Return flat list of lessons."""
    out: list[LessonRow] = []
    for level, fname in LEVEL_FILES.items():
        path = catalog_dir / fname
        if not path.exists():
            raise FileNotFoundError(f"Missing catalog: {path}")
        wb = load_workbook(path, read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        rows = list(ws.iter_rows(values_only=True))
        wb.close()
        # Header is at row 2 (0-indexed) → data starts row 3
        for r in rows[3:]:
            lesson = _parse_row(r, level)
            if lesson is not None:
                out.append(lesson)
    return out


if __name__ == "__main__":
    import json
    import sys

    catalog = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    lessons = parse_all(catalog)
    print(f"Parsed {len(lessons)} lessons")
    by_level: dict[str, int] = {}
    for l in lessons:
        by_level[l.level] = by_level.get(l.level, 0) + 1
    for k, v in sorted(by_level.items()):
        print(f"  {k}: {v}")
    print("--- sample first lesson ---")
    print(json.dumps(lessons[0].to_dict(), ensure_ascii=False, indent=2))
