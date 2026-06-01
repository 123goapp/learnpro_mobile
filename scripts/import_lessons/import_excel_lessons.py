"""Replace all LearnPath content in DB with what's in the 6 Excel catalogs.

Usage:
  # Dry-run (parses Excel, infers fill-blank answers, prints summary; NO DB write)
  python3 import_excel_lessons.py --catalog /path/to/LearnPath --dry-run

  # Apply (TRUNCATE + INSERT)
  python3 import_excel_lessons.py --catalog /path/to/LearnPath --apply

Env vars required:
  DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
  OPENAI_API_KEY      (optional — for fill-blank answer inference)

What it does (in one transaction):
  1. TRUNCATE these tables (RESTART IDENTITY CASCADE):
        learning_lesson, learning_content, learning_word, learning_grammar_point,
        learning_content_curated, steps, step_contents,
        speak, speak_steps, speak_step_contents,
        roleplay, roleplay_task, roleplay_curated,
        lesson_bundle, learning_unit, learning_level,
        user_progress_history, user_progress_learning_lesson_history,
        evaluation_histories, lesson_history_summary, lesson_evaluation_summaries,
        progress_roleplay_livekit, history_roleplay_livekit,
        speak_word_history.
  2. INSERT 6 levels, N units, 233 learning_lesson (+ content + words + grammar +
     curated + steps), 233 speak (+ 3 steps each), 233 roleplay (+ 3 tasks +
     curated), 233 lesson_bundle.
  3. Flush Redis cache (`FLUSHDB`).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

# Local imports
sys.path.insert(0, str(Path(__file__).parent))
from parse_excel import LessonRow, parse_all  # noqa: E402
from infer_answers import fill_answers  # noqa: E402


# Tables wiped in dependency order (children first, then parents).
TRUNCATE_TABLES = [
    # User-generated data (orphan FK after content swap)
    "user_progress_learning_lesson_history",
    "user_progress_history",
    "evaluation_histories",
    "lesson_history_summary",
    "lesson_evaluation_summaries",
    "progress_roleplay_livekit",
    "history_roleplay_livekit",
    "speak_word_history",
    # Content (children)
    "step_contents",
    "steps",
    "learning_word",
    "learning_grammar_point",
    "learning_content_curated",
    "learning_content",
    "speak_step_contents",
    "speak_steps",
    "roleplay_task",
    "roleplay_curated",
    "lesson_bundle",
    # Parents
    "learning_lesson",
    "speak",
    "roleplay",
    "learning_unit",
    "learning_level",
]


LEVEL_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"]

# Maps CEFR code → level_enum numeric label (DB stores '1'..'6' as enum)
LEVEL_ENUM_MAP = {"A1": "1", "A2": "2", "B1": "3", "B2": "4", "C1": "5", "C2": "6"}

# speak.typeGoal — pick a reasonable default per unit title keyword
SPEAK_GOAL_MAP = [
    ("travel", "Travel & Living Abroad"),
    ("career", "Career & Work"),
    ("work", "Career & Work"),
    ("exam", "Exams & Academic"),
    ("confidence", "Confidence & Fluency"),
    ("fluency", "Confidence & Fluency"),
]


def speak_goal_for(unit_title: str) -> str:
    lo = unit_title.lower()
    for needle, goal in SPEAK_GOAL_MAP:
        if needle in lo:
            return goal
    return "Daily Conversation"


@contextmanager
def db_conn() -> Iterator[psycopg.Connection]:
    dsn = (
        f"host={os.environ['DB_HOST']} "
        f"port={os.environ.get('DB_PORT', '5432')} "
        f"dbname={os.environ['DB_NAME']} "
        f"user={os.environ['DB_USER']} "
        f"password={os.environ['DB_PASSWORD']}"
    )
    with psycopg.connect(dsn, row_factory=dict_row) as conn:
        yield conn


def truncate_all(cur: psycopg.Cursor) -> None:
    """TRUNCATE every table, restart identity, CASCADE. Single statement."""
    # Quote table names that match a Postgres reserved word or have caps
    tables_sql = ", ".join(f'"{t}"' for t in TRUNCATE_TABLES)
    cur.execute(f"TRUNCATE TABLE {tables_sql} RESTART IDENTITY CASCADE")


# --- INSERT helpers ---


def insert_levels(cur: psycopg.Cursor) -> dict[str, int]:
    """Returns map of CEFR code → learning_level.id."""
    out: dict[str, int] = {}
    for name in LEVEL_ORDER:
        cur.execute(
            """
            INSERT INTO learning_level (name, description, "createdAt", "updatedAt")
            VALUES (%s::level_enum, %s, NOW(), NOW())
            RETURNING id
            """,
            (LEVEL_ENUM_MAP[name], f"CEFR level {name}"),
        )
        out[name] = cur.fetchone()["id"]
    return out


def insert_units(
    cur: psycopg.Cursor,
    lessons: list[LessonRow],
    level_ids: dict[str, int],
) -> dict[tuple[str, int], int]:
    """One unit row per (level, unit_order). Returns {(level, unit_order): unit_id}."""
    # gather unique units with metadata
    seen: dict[tuple[str, int], tuple[str, int]] = {}  # key → (title, totalLessons)
    counts: dict[tuple[str, int], int] = {}
    for l in lessons:
        key = (l.level, l.unit_order)
        seen.setdefault(key, (l.unit_title, 0))
        counts[key] = counts.get(key, 0) + 1
    out: dict[tuple[str, int], int] = {}
    for (level, unit_order), (title, _) in sorted(seen.items()):
        total = counts[(level, unit_order)]
        cur.execute(
            """
            INSERT INTO learning_unit
              ("levelId", "order", title, "totalLessons", "createdAt", "updatedAt")
            VALUES (%s, %s, %s, %s, NOW(), NOW())
            RETURNING id
            """,
            (level_ids[level], unit_order, title, total),
        )
        out[(level, unit_order)] = cur.fetchone()["id"]
    return out


def insert_lesson_block(
    cur: psycopg.Cursor,
    l: LessonRow,
    level_id: int,
    unit_id: int,
) -> tuple[int, int, int]:
    """Insert one lesson + speak + roleplay; return (learning_lesson_id, speak_id, roleplay_id)."""

    # 1. learning_lesson
    cur.execute(
        """
        INSERT INTO learning_lesson
          (title, type, level, "unitId", "order", icon, description,
           "isActive", lesson_benchmark_time, "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s, %s, %s, TRUE, %s, NOW(), NOW())
        RETURNING id
        """,
        (
            l.lesson_title,
            "lesson",
            level_id,
            unit_id,
            l.lesson_order,
            l.icon,
            l.description,
            l.duration_min * 60,
        ),
    )
    lesson_id = cur.fetchone()["id"]

    # 2. learning_content (1 row container)
    cur.execute(
        """
        INSERT INTO learning_content
          ("lessonId", title, description, prompt,
           "lectureAvailable", "practiceAvailable",
           "exerciseWordsCount", "exerciseGrammarCount",
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, TRUE, TRUE, %s, %s, NOW(), NOW())
        RETURNING id
        """,
        (lesson_id, l.lesson_title, l.description, l.goals,
         len(l.vocab), 1 if l.grammar_point else 0),
    )
    content_id = cur.fetchone()["id"]

    # 3. learning_word × N
    word_ids: list[int] = []
    for w in l.vocab:
        cur.execute(
            """
            INSERT INTO learning_word
              ("contentId", text, ipa, meaning, "pronunciationAudioUrl",
               "createdAt", "updatedAt")
            VALUES (%s, %s, %s, %s, %s, NOW(), NOW())
            RETURNING id
            """,
            (content_id, w, "", "", ""),
        )
        word_ids.append(cur.fetchone()["id"])

    # 4. learning_grammar_point × 1
    if l.grammar_point:
        cur.execute(
            """
            INSERT INTO learning_grammar_point
              ("contentId", "grammarPoint", example, "createdAt", "updatedAt")
            VALUES (%s, %s, %s, NOW(), NOW())
            """,
            (content_id, l.grammar_point, l.grammar_example),
        )

    # 5. steps + step_contents (CRITICAL — these drive score% calc on Result screen)
    step_order = 1

    def _insert_step(stype: str, title: str, word_or_struct: str, example: str) -> None:
        nonlocal step_order
        cur.execute(
            """
            INSERT INTO steps
              ("lessonId", "order", type, title, word_or_structure, example,
               language, "maxAttempts", "userAction", audio_link, audio_name)
            VALUES (%s, %s, %s::"steps_type_enum", %s, %s, %s, 'en', 3, TRUE, NULL, NULL)
            RETURNING id
            """,
            (lesson_id, step_order, stype, title, word_or_struct, example),
        )
        sid = cur.fetchone()["id"]
        cur.execute(
            """
            INSERT INTO step_contents ("stepId", language, content, voice_link)
            VALUES (%s, 'en', %s, NULL)
            """,
            (sid, example or title),
        )
        step_order += 1

    if l.greeting:
        _insert_step("greeting", l.lesson_title, "", l.greeting)
    for w in l.vocab:
        _insert_step("vocabulary", w, w, w)
    if l.grammar_point:
        _insert_step("grammar", l.grammar_point, l.grammar_point, l.grammar_example)
    for fb in l.fill_blanks:
        _insert_step("blank", fb.sentence, fb.blank, fb.sentence)

    # 6. learning_content_curated (1 row, JSON columns)
    fill_blank_json = [
        {
            "questionId": f"{l.code}-fb{i + 1}",
            "sentence": fb.sentence,
            "blank": fb.blank,
            "choices": fb.choices,
        }
        for i, fb in enumerate(l.fill_blanks)
    ]
    warmup_json = {
        "opening": l.greeting or f"Welcome to {l.lesson_title}",
        "prompts": [
            f"What do you already know about {l.lesson_title.lower()}?",
            f"Can you guess what '{l.vocab[0]}' means?" if l.vocab else "",
        ],
    }
    warmup_json["prompts"] = [p for p in warmup_json["prompts"] if p]
    vocab_notes_json = {
        str(word_ids[i]): {
            "note": f"Practice: {w}",
            "exampleSentence": f"I use '{w}' when talking about {l.lesson_title.lower()}.",
        }
        for i, w in enumerate(l.vocab)
    }
    grammar_ext_json = {
        "1": [l.grammar_example] if l.grammar_example else [],
    }
    cur.execute(
        """
        INSERT INTO learning_content_curated
          ("lessonId", "fillBlankQuestions", "warmupScript",
           "vocabTeachingNotes", "grammarExamplesExtended",
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s, NOW(), NOW())
        """,
        (
            lesson_id,
            Jsonb(fill_blank_json),
            Jsonb(warmup_json),
            Jsonb(vocab_notes_json),
            Jsonb(grammar_ext_json),
        ),
    )

    # 7. speak (Tab 2). Note: speak.words/sentences are INT counters, not arrays.
    cur.execute(
        """
        INSERT INTO speak
          (title, description, "levelId", "order", icon,
           duration, "typeGoal", "typeLearning", "typeLevel",
           "userId", words, sentences, thumbnail,
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s,
                %s, %s::speak_typegoal_enum, 'LEARNING'::speak_typelearning_enum, %s,
                NULL, %s, %s, '', NOW(), NOW())
        RETURNING id
        """,
        (
            l.lesson_title,
            l.description,
            level_id,
            l.lesson_order,
            l.icon,
            f"{l.duration_min}",
            speak_goal_for(l.unit_title),
            l.level,
            len(l.vocab),
            len(l.speak_sentences),
        ),
    )
    speak_id = cur.fetchone()["id"]

    for i, sent in enumerate(l.speak_sentences, 1):
        cur.execute(
            """
            INSERT INTO speak_steps
              ("speakId", "order", example, "createdAt", "updatedAt")
            VALUES (%s, %s, %s, NOW(), NOW())
            RETURNING id
            """,
            (speak_id, i, sent),
        )
        speak_step_id = cur.fetchone()["id"]
        cur.execute(
            """
            INSERT INTO speak_step_contents
              ("stepId", language, content, meaning, voices, "isEvaluation")
            VALUES (%s, 'en', %s, '', NULL, TRUE)
            """,
            (speak_step_id, sent),
        )

    # 8. roleplay (Tab 3 — typeLearning=LEARNING since it's in the lesson bundle)
    cur.execute(
        """
        INSERT INTO roleplay
          (name, scenario, description, "levelId", "subTheme",
           "keyVocabularies", "openingLine", "roleAI", "roleLearner",
           "typeLearning", "isCustom", "isPremium", "userId", "characterId",
           "categoryId", "scenarioTag", icon, avatar,
           "lessonBackground", time_silient_learn, time_voice_learn,
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s,
                %s, %s, %s, %s,
                'LEARNING'::roleplay_typelearning_enum, FALSE, FALSE, NULL, NULL,
                NULL, %s, %s, NULL,
                NULL, '0', '0',
                NOW(), NOW())
        RETURNING id
        """,
        (
            l.lesson_title,
            l.rp_scenario,
            l.description,
            level_id,
            l.unit_title,
            l.vocab,  # varchar[]
            f"Hi! Let's practice {l.lesson_title.lower()}.",
            l.rp_role_ai,
            l.rp_role_learner,
            l.level,
            l.icon,
        ),
    )
    roleplay_id = cur.fetchone()["id"]

    for i, t in enumerate(l.rp_tasks, 1):
        cur.execute(
            """
            INSERT INTO roleplay_task
              ("roleplayId", "taskOrder", title, content, example,
               "createdAt", "updatedAt")
            VALUES (%s, %s, %s, %s, %s, NOW(), NOW())
            """,
            (roleplay_id, i, t.title, t.title, t.example),
        )

    # roleplay_curated
    task_hints_json = {
        str(i + 1): [t.example] for i, t in enumerate(l.rp_tasks) if t.example
    }
    opening_variants = [
        f"Hello! Ready to practice {l.lesson_title.lower()}?",
        f"Hi there! Let's start.",
    ]
    success_criteria = {
        "minTurns": 3,
        "keyVocabHit": l.vocab[:3],
    }
    cur.execute(
        """
        INSERT INTO roleplay_curated
          ("roleplayId", "taskHints", "openingVariants", "successCriteria",
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, NOW(), NOW())
        """,
        (
            roleplay_id,
            Jsonb(task_hints_json),
            Jsonb(opening_variants),
            Jsonb(success_criteria),
        ),
    )

    return lesson_id, speak_id, roleplay_id


def insert_bundle(
    cur: psycopg.Cursor,
    unit_id: int,
    lesson_id: int,
    speak_id: int,
    roleplay_id: int,
) -> int:
    cur.execute(
        """
        INSERT INTO lesson_bundle
          ("unitId", "learningLessonId", "speakId", "roleplayId",
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, NOW(), NOW())
        RETURNING id
        """,
        (unit_id, lesson_id, speak_id, roleplay_id),
    )
    return cur.fetchone()["id"]


def flush_redis() -> None:
    """Optional — only fires if REDIS_HOST is set."""
    host = os.environ.get("REDIS_HOST")
    if not host:
        print("[redis] REDIS_HOST not set — skipping flush", file=sys.stderr)
        return
    try:
        import redis  # type: ignore
    except ImportError:
        print("[redis] python `redis` package missing — skipping flush",
              file=sys.stderr)
        return
    port = int(os.environ.get("REDIS_PORT", "6379"))
    password = os.environ.get("REDIS_PASSWORD")
    r = redis.Redis(host=host, port=port, password=password, db=0)
    r.flushdb()
    print("[redis] FLUSHDB done", file=sys.stderr)


def verify_counts(cur: psycopg.Cursor) -> None:
    tables_expected = [
        ("learning_level", 6),
        ("learning_lesson", 233),
        ("lesson_bundle", 233),
        ("speak", 233),
        ("roleplay", 233),
        ("roleplay_task", 233 * 3),
    ]
    print("\n=== Verify ===")
    for t, exp in tables_expected:
        cur.execute(f'SELECT COUNT(*) AS c FROM "{t}"')
        actual = cur.fetchone()["c"]
        mark = "✓" if actual == exp else "✗"
        print(f"  {mark} {t}: {actual} (expected {exp})")
    cur.execute(
        "SELECT type, COUNT(*) AS c FROM steps GROUP BY type ORDER BY type"
    )
    print("  steps by type:")
    for r in cur.fetchall():
        print(f"    {r['type']}: {r['c']}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--catalog", required=True,
                    help="Directory containing the 6 .xlsx catalog files")
    ap.add_argument("--dry-run", action="store_true", help="No DB write")
    ap.add_argument("--apply", action="store_true", help="Execute the import")
    ap.add_argument("--no-infer", action="store_true",
                    help="Skip OpenAI fill-blank inference (use heuristic + choices[0])")
    args = ap.parse_args()

    if not (args.dry_run or args.apply):
        ap.error("Pass either --dry-run or --apply")

    catalog = Path(args.catalog)
    lessons = parse_all(catalog)
    print(f"Parsed {len(lessons)} lessons from {catalog}")

    # Fill in `blank` answers
    api_key = None if args.no_infer else os.environ.get("OPENAI_API_KEY")
    fill_answers(lessons, api_key)

    # Summary
    by_level: dict[str, int] = {}
    for l in lessons:
        by_level[l.level] = by_level.get(l.level, 0) + 1
    for k in LEVEL_ORDER:
        print(f"  {k}: {by_level.get(k, 0)}")

    if args.dry_run:
        # Print a few sample lessons fully resolved
        print("\n=== Sample lesson A1-U1-L1 (after answer inference) ===")
        sample = next((l for l in lessons if l.code == "A1-U1-L1"), lessons[0])
        print(json.dumps({
            "code": sample.code,
            "level": sample.level,
            "unit_title": sample.unit_title,
            "lesson_title": sample.lesson_title,
            "vocab": sample.vocab,
            "grammar_point": sample.grammar_point,
            "grammar_example": sample.grammar_example,
            "fill_blanks": [
                {"sentence": fb.sentence, "blank": fb.blank, "choices": fb.choices}
                for fb in sample.fill_blanks
            ],
            "speak_sentences": sample.speak_sentences,
            "rp_scenario": sample.rp_scenario,
            "rp_role_ai": sample.rp_role_ai,
            "rp_tasks": [{"title": t.title, "example": t.example}
                         for t in sample.rp_tasks],
        }, ensure_ascii=False, indent=2))
        print("\nDRY-RUN complete. No DB write.")
        return 0

    # APPLY mode — wrap in one transaction
    with db_conn() as conn:
        conn.autocommit = False
        try:
            with conn.cursor() as cur:
                print("\n[apply] TRUNCATE tables...")
                truncate_all(cur)

                print("[apply] INSERT levels...")
                level_ids = insert_levels(cur)

                print("[apply] INSERT units...")
                unit_ids = insert_units(cur, lessons, level_ids)

                print(f"[apply] INSERT {len(lessons)} lessons + bundles...")
                for i, l in enumerate(lessons, 1):
                    lvl_id = level_ids[l.level]
                    unit_id = unit_ids[(l.level, l.unit_order)]
                    lid, sid, rid = insert_lesson_block(cur, l, lvl_id, unit_id)
                    insert_bundle(cur, unit_id, lid, sid, rid)
                    if i % 50 == 0:
                        print(f"  ... {i}/{len(lessons)}")

                verify_counts(cur)
            conn.commit()
            print("[apply] COMMIT done")
        except Exception:
            conn.rollback()
            print("[apply] ROLLBACK due to error", file=sys.stderr)
            raise

    flush_redis()
    print("\n=== Import complete ===")
    return 0


if __name__ == "__main__":
    sys.exit(main())
