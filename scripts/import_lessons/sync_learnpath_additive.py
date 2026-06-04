"""ADDITIVE LearnPath sync — bring the live DB up to the 6 Excel catalogs
WITHOUT destroying user progress or standalone (non-LearnPath) content.

Unlike `import_excel_lessons.py` (which TRUNCATEs everything), this script:

  1. INSERTs only the LearnPath levels/units/lessons that are MISSING from the
     DB (matched by CEFR-ordinal + unit_order + lesson_order). In practice the
     whole B1 level (35 lessons) is missing; everything else already exists.
  2. BACKFILLs `learning_content_curated` + `roleplay_curated` for every
     LearnPath lesson that currently has no curated row (the prod-sync left
     these two tables empty for all 233 lessons).
  3. Optionally DELETEs an empty/duplicate junk `learning_level` row.

It NEVER touches user_progress_history / evaluation_histories /
history_roleplay_livekit / standalone roleplay / standalone speak.

Matching convention (verified against live DB):
  - learning_lesson.level  = CEFR ordinal (1=A1 .. 6=C2)   ← NOT the level table id
  - learning_unit.levelId  = learning_level.id
  - learning_level.name    = CEFR ordinal as level_enum ('1'..'6')
  A LearnPath lesson is keyed by (ordinal, unit_order, lesson_order); titles
  match the Excel verbatim so they double as a sanity check.

Usage:
  # Dry-run — parse + infer + match + print the full plan, NO DB write
  python3 sync_learnpath_additive.py --catalog /path/to/LearnPath --dry-run

  # Apply (one transaction) then FLUSHDB
  python3 sync_learnpath_additive.py --catalog /path/to/LearnPath --apply \
      [--delete-junk-level 6]

Env: DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD
     OPENAI_API_KEY  (optional, for fill-blank answer inference)
     REDIS_HOST REDIS_PORT REDIS_PASSWORD  (optional, FLUSHDB after apply)
"""

from __future__ import annotations

import argparse
import os
import sys
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

sys.path.insert(0, str(Path(__file__).parent))
from parse_excel import LessonRow, parse_all  # noqa: E402
from infer_answers import fill_answers  # noqa: E402


# CEFR code → ordinal (the value stored in learning_lesson.level AND, as a
# string, in learning_level.name).
CEFR_ORDINAL = {"A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5, "C2": 6}


def _norm(s: str) -> str:
    """Normalize a title for matching: trim, lowercase, collapse whitespace."""
    return " ".join((s or "").split()).lower()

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


# ---------------------------------------------------------------- curated JSON


def build_lc_curated(l: LessonRow, word_ids: list[int]) -> dict[str, Any]:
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
            p
            for p in [
                f"What do you already know about {l.lesson_title.lower()}?",
                f"Can you guess what '{l.vocab[0]}' means?" if l.vocab else "",
            ]
            if p
        ],
    }
    vocab_notes_json = {
        str(word_ids[i]): {
            "note": f"Practice: {w}",
            "exampleSentence": f"I use '{w}' when talking about {l.lesson_title.lower()}.",
        }
        for i, w in enumerate(l.vocab)
        if i < len(word_ids)
    }
    grammar_ext_json = {"1": [l.grammar_example] if l.grammar_example else []}
    return {
        "fillBlankQuestions": fill_blank_json,
        "warmupScript": warmup_json,
        "vocabTeachingNotes": vocab_notes_json,
        "grammarExamplesExtended": grammar_ext_json,
    }


def build_rp_curated(l: LessonRow) -> dict[str, Any]:
    task_hints_json = {
        str(i + 1): [t.example] for i, t in enumerate(l.rp_tasks) if t.example
    }
    opening_variants = [
        f"Hello! Ready to practice {l.lesson_title.lower()}?",
        "Hi there! Let's start.",
    ]
    success_criteria = {"minTurns": 3, "keyVocabHit": l.vocab[:3]}
    return {
        "taskHints": task_hints_json,
        "openingVariants": opening_variants,
        "successCriteria": success_criteria,
    }


def insert_lc_curated(cur: psycopg.Cursor, lesson_id: int, c: dict[str, Any]) -> None:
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
            Jsonb(c["fillBlankQuestions"]),
            Jsonb(c["warmupScript"]),
            Jsonb(c["vocabTeachingNotes"]),
            Jsonb(c["grammarExamplesExtended"]),
        ),
    )


def insert_rp_curated(cur: psycopg.Cursor, roleplay_id: int, c: dict[str, Any]) -> None:
    cur.execute(
        """
        INSERT INTO roleplay_curated
          ("roleplayId", "taskHints", "openingVariants", "successCriteria",
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, NOW(), NOW())
        """,
        (
            roleplay_id,
            Jsonb(c["taskHints"]),
            Jsonb(c["openingVariants"]),
            Jsonb(c["successCriteria"]),
        ),
    )


# ------------------------------------------------------------- lesson inserts


def insert_lesson_block(
    cur: psycopg.Cursor, l: LessonRow, ordinal: int, unit_id: int
) -> tuple[int, int, int, list[int]]:
    """Insert learning_lesson(+content+words+grammar+steps) + speak(+steps) +
    roleplay(+tasks). Returns (lesson_id, speak_id, roleplay_id, word_ids).
    learning_lesson.level = CEFR ordinal (matches existing rows)."""

    cur.execute(
        """
        INSERT INTO learning_lesson
          (title, type, level, "unitId", "order", icon, description,
           "isActive", lesson_benchmark_time, "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s, %s, %s, TRUE, %s, NOW(), NOW())
        RETURNING id
        """,
        (l.lesson_title, "lesson", ordinal, unit_id, l.lesson_order, l.icon,
         l.description, l.duration_min * 60),
    )
    lesson_id = cur.fetchone()["id"]

    cur.execute(
        """
        INSERT INTO learning_content
          ("lessonId", title, description, prompt,
           "lectureAvailable", "practiceAvailable",
           "exerciseWordsCount", "exerciseGrammarCount", "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, TRUE, TRUE, %s, %s, NOW(), NOW())
        RETURNING id
        """,
        (lesson_id, l.lesson_title, l.description, l.goals,
         len(l.vocab), 1 if l.grammar_point else 0),
    )
    content_id = cur.fetchone()["id"]

    word_ids: list[int] = []
    for w in l.vocab:
        cur.execute(
            """
            INSERT INTO learning_word
              ("contentId", text, ipa, meaning, "pronunciationAudioUrl",
               "createdAt", "updatedAt")
            VALUES (%s, %s, '', '', '', NOW(), NOW())
            RETURNING id
            """,
            (content_id, w),
        )
        word_ids.append(cur.fetchone()["id"])

    if l.grammar_point:
        cur.execute(
            """
            INSERT INTO learning_grammar_point
              ("contentId", "grammarPoint", example, "createdAt", "updatedAt")
            VALUES (%s, %s, %s, NOW(), NOW())
            """,
            (content_id, l.grammar_point, l.grammar_example),
        )

    step_order = 1

    def _step(stype: str, title: str, struct: str, example: str) -> None:
        nonlocal step_order
        cur.execute(
            """
            INSERT INTO steps
              ("lessonId", "order", type, title, word_or_structure, example,
               language, "maxAttempts", "userAction", audio_link, audio_name)
            VALUES (%s, %s, %s::"steps_type_enum", %s, %s, %s, 'en', 3, TRUE, NULL, NULL)
            RETURNING id
            """,
            (lesson_id, step_order, stype, title, struct, example),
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
        _step("greeting", l.lesson_title, "", l.greeting)
    for w in l.vocab:
        _step("vocabulary", w, w, w)
    if l.grammar_point:
        _step("grammar", l.grammar_point, l.grammar_point, l.grammar_example)
    for fb in l.fill_blanks:
        _step("blank", fb.sentence, fb.blank, fb.sentence)

    # speak
    cur.execute(
        """
        INSERT INTO speak
          (title, description, "levelId", "order", icon,
           duration, "typeGoal", "typeLearning", "typeLevel",
           "userId", words, sentences, thumbnail, "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s, %s, %s::speak_typegoal_enum,
                'LEARNING'::speak_typelearning_enum, %s, NULL, %s, %s, '',
                NOW(), NOW())
        RETURNING id
        """,
        (l.lesson_title, l.description, unit_level_id_for_speak, l.lesson_order,
         l.icon, f"{l.duration_min}", speak_goal_for(l.unit_title), l.level,
         len(l.vocab), len(l.speak_sentences)),
    )
    speak_id = cur.fetchone()["id"]
    for i, sent in enumerate(l.speak_sentences, 1):
        cur.execute(
            """
            INSERT INTO speak_steps ("speakId", "order", example, "createdAt", "updatedAt")
            VALUES (%s, %s, %s, NOW(), NOW())
            RETURNING id
            """,
            (speak_id, i, sent),
        )
        ss_id = cur.fetchone()["id"]
        cur.execute(
            """
            INSERT INTO speak_step_contents
              ("stepId", language, content, meaning, voices, "isEvaluation")
            VALUES (%s, 'en', %s, '', NULL, TRUE)
            """,
            (ss_id, sent),
        )

    # roleplay
    cur.execute(
        """
        INSERT INTO roleplay
          (name, scenario, description, "levelId", "subTheme",
           "keyVocabularies", "openingLine", "roleAI", "roleLearner",
           "typeLearning", "isCustom", "isPremium", "userId", "characterId",
           "categoryId", "scenarioTag", icon, avatar,
           "lessonBackground", time_silient_learn, time_voice_learn,
           "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s,
                'LEARNING'::roleplay_typelearning_enum, FALSE, FALSE, NULL, NULL,
                NULL, %s, %s, NULL, NULL, '0', '0', NOW(), NOW())
        RETURNING id
        """,
        (l.lesson_title, l.rp_scenario, l.description, unit_level_id_for_speak,
         l.unit_title, l.vocab, f"Hi! Let's practice {l.lesson_title.lower()}.",
         l.rp_role_ai, l.rp_role_learner, l.level, l.icon),
    )
    roleplay_id = cur.fetchone()["id"]
    for i, t in enumerate(l.rp_tasks, 1):
        cur.execute(
            """
            INSERT INTO roleplay_task
              ("roleplayId", "taskOrder", title, content, example, "createdAt", "updatedAt")
            VALUES (%s, %s, %s, %s, %s, NOW(), NOW())
            """,
            (roleplay_id, i, t.title, t.title, t.example),
        )

    return lesson_id, speak_id, roleplay_id, word_ids


# NOTE: speak.levelId / roleplay.levelId reference learning_level.id. For the
# missing B1 level we resolve that id once and stash it in this module global
# so insert_lesson_block can read it without threading another param.
unit_level_id_for_speak: int = 0


def insert_bundle(cur, unit_id, lesson_id, speak_id, roleplay_id) -> int:
    cur.execute(
        """
        INSERT INTO lesson_bundle
          ("unitId", "learningLessonId", "speakId", "roleplayId", "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, NOW(), NOW())
        RETURNING id
        """,
        (unit_id, lesson_id, speak_id, roleplay_id),
    )
    return cur.fetchone()["id"]


# ------------------------------------------------------------------- DB state


def load_db_state(cur: psycopg.Cursor) -> dict[str, Any]:
    cur.execute('SELECT id, name FROM learning_level')
    levels = cur.fetchall()  # name is enum '1'..'6'
    # level id per ordinal (prefer a level that actually has units)
    cur.execute(
        '''SELECT lvl.id, lvl.name, COUNT(lu.id) units
           FROM learning_level lvl LEFT JOIN learning_unit lu ON lu."levelId"=lvl.id
           GROUP BY lvl.id, lvl.name'''
    )
    level_rows = cur.fetchall()

    cur.execute(
        '''SELECT lsn.id lesson_id, lsn.level ordinal, lu."order" unit_order,
                  lu.title unit_title, lsn.title lesson_title,
                  lc.id content_id, lb."roleplayId" roleplay_id
           FROM learning_lesson lsn
           JOIN learning_unit lu ON lu.id=lsn."unitId"
           LEFT JOIN learning_content lc ON lc."lessonId"=lsn.id
           LEFT JOIN lesson_bundle lb ON lb."learningLessonId"=lsn.id'''
    )
    lessons = cur.fetchall()

    cur.execute('SELECT id, "contentId" FROM learning_word ORDER BY id')
    words_by_content: dict[int, list[int]] = {}
    for r in cur.fetchall():
        words_by_content.setdefault(r["contentId"], []).append(r["id"])

    cur.execute('SELECT "lessonId" FROM learning_content_curated')
    lc_curated = {r["lessonId"] for r in cur.fetchall()}
    cur.execute('SELECT "roleplayId" FROM roleplay_curated')
    rp_curated = {r["roleplayId"] for r in cur.fetchall()}

    # Key by (ordinal, normalized unit title, normalized lesson title) — robust
    # against the DB's inconsistent lesson.order numbering (global in some
    # levels, per-unit in others). Titles match the Excel verbatim.
    existing: dict[tuple[int, str, str], dict[str, Any]] = {}
    for r in lessons:
        key = (r["ordinal"], _norm(r["unit_title"]), _norm(r["lesson_title"]))
        existing[key] = {
            "lesson_id": r["lesson_id"],
            "content_id": r["content_id"],
            "roleplay_id": r["roleplay_id"],
            "word_ids": words_by_content.get(r["content_id"], []),
        }

    return {
        "levels": levels,
        "level_rows": level_rows,
        "existing": existing,
        "lc_curated": lc_curated,
        "rp_curated": rp_curated,
    }


def resolve_level_id(level_rows: list[dict[str, Any]], ordinal: int) -> int | None:
    """Pick the learning_level.id for a CEFR ordinal — prefer one with units."""
    cands = [r for r in level_rows if str(r["name"]) == str(ordinal)]
    if not cands:
        return None
    cands.sort(key=lambda r: (-int(r["units"]), int(r["id"])))
    return int(cands[0]["id"])


# ----------------------------------------------------------------------- main


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--catalog", required=True)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--no-infer", action="store_true")
    ap.add_argument("--delete-junk-level", type=int, default=None,
                    help="learning_level.id to delete IF it has 0 units/lessons")
    args = ap.parse_args()
    if not (args.dry_run or args.apply):
        ap.error("Pass either --dry-run or --apply")

    lessons = parse_all(Path(args.catalog))
    print(f"Parsed {len(lessons)} lessons from {args.catalog}")
    fill_answers(lessons, None if args.no_infer else os.environ.get("OPENAI_API_KEY"))

    by_level: dict[str, int] = {}
    for l in lessons:
        by_level[l.level] = by_level.get(l.level, 0) + 1
    print("  Excel per-level:", dict(sorted(by_level.items())))

    global unit_level_id_for_speak

    with db_conn() as conn:
        conn.autocommit = False
        with conn.cursor() as cur:
            st = load_db_state(cur)
            existing = st["existing"]
            lc_curated: set[int] = st["lc_curated"]
            rp_curated: set[int] = st["rp_curated"]

            # Classify every Excel lesson.
            to_insert: list[LessonRow] = []
            matched: list[tuple[LessonRow, dict[str, Any]]] = []
            for l in lessons:
                ordn = CEFR_ORDINAL[l.level]
                key = (ordn, _norm(l.unit_title), _norm(l.lesson_title))
                if key in existing:
                    matched.append((l, existing[key]))
                else:
                    to_insert.append(l)

            # curated backfill plan for EXISTING matched lessons
            lc_backfill = [
                (l, info) for (l, info) in matched
                if info["lesson_id"] not in lc_curated
            ]
            rp_backfill = [
                (l, info) for (l, info) in matched
                if info["roleplay_id"] and info["roleplay_id"] not in rp_curated
            ]

            print("\n=== PLAN ===")
            print(f"  Existing matched lessons : {len(matched)}")
            print(f"  Lessons to INSERT (missing): {len(to_insert)}")
            ins_by_level: dict[str, int] = {}
            for l in to_insert:
                ins_by_level[l.level] = ins_by_level.get(l.level, 0) + 1
            print(f"    by level: {dict(sorted(ins_by_level.items()))}")
            print(f"  learning_content_curated backfill (existing): {len(lc_backfill)}")
            print(f"  roleplay_curated backfill (existing)        : {len(rp_backfill)}")
            print(f"  + curated for newly-inserted lessons        : {len(to_insert)}")

            # unmatched DB lessons (present in DB, not in Excel) — report only
            excel_keys = {(CEFR_ORDINAL[l.level], _norm(l.unit_title), _norm(l.lesson_title)) for l in lessons}
            db_only = [k for k in existing if k not in excel_keys]
            print(f"  DB lessons NOT in Excel (left untouched)    : {len(db_only)}")
            if db_only[:10]:
                print(f"    sample: {sorted(db_only)[:10]}")

            # junk level check
            if args.delete_junk_level is not None:
                jl = args.delete_junk_level
                row = next((r for r in st["level_rows"] if int(r["id"]) == jl), None)
                if row is None:
                    print(f"  [junk-level] id={jl} not found — skip")
                elif int(row["units"]) != 0:
                    print(f"  [junk-level] id={jl} has {row['units']} units — REFUSING to delete")
                    args.delete_junk_level = None
                else:
                    print(f"  [junk-level] id={jl} (name='{row['name']}', 0 units) → will DELETE")

            if args.dry_run:
                conn.rollback()
                print("\nDRY-RUN complete. No DB write.")
                return 0

            # ---- APPLY ----
            # 1) Insert missing lessons (group by level → ensure units exist).
            inserted_count = 0
            # cache: (ordinal, unit_order) -> unit_id (existing or newly made)
            cur.execute(
                '''SELECT lu.id, lvl.name ordinal, lu."order" unit_order
                   FROM learning_unit lu JOIN learning_level lvl ON lvl.id=lu."levelId"'''
            )
            unit_cache: dict[tuple[int, int], int] = {
                (int(r["ordinal"]), r["unit_order"]): r["id"] for r in cur.fetchall()
            }

            # precompute totalLessons per (level, unit_order) from Excel
            unit_totals: dict[tuple[str, int], int] = {}
            unit_titles: dict[tuple[str, int], str] = {}
            for l in lessons:
                k = (l.level, l.unit_order)
                unit_totals[k] = unit_totals.get(k, 0) + 1
                unit_titles.setdefault(k, l.unit_title)

            for l in to_insert:
                ordn = CEFR_ORDINAL[l.level]
                level_id = resolve_level_id(st["level_rows"], ordn)
                if level_id is None:
                    raise RuntimeError(f"No learning_level row for ordinal {ordn} ({l.level})")
                unit_level_id_for_speak = level_id
                ukey = (ordn, l.unit_order)
                if ukey not in unit_cache:
                    cur.execute(
                        """
                        INSERT INTO learning_unit
                          ("levelId", "order", title, "totalLessons", "createdAt", "updatedAt")
                        VALUES (%s, %s, %s, %s, NOW(), NOW())
                        RETURNING id
                        """,
                        (level_id, l.unit_order, unit_titles[(l.level, l.unit_order)],
                         unit_totals[(l.level, l.unit_order)]),
                    )
                    unit_cache[ukey] = cur.fetchone()["id"]
                unit_id = unit_cache[ukey]

                lid, sid, rid, word_ids = insert_lesson_block(cur, l, ordn, unit_id)
                insert_bundle(cur, unit_id, lid, sid, rid)
                # curated for the new lesson
                insert_lc_curated(cur, lid, build_lc_curated(l, word_ids))
                insert_rp_curated(cur, rid, build_rp_curated(l))
                inserted_count += 1

            # 2) Backfill curated for existing matched lessons.
            for l, info in lc_backfill:
                insert_lc_curated(cur, info["lesson_id"],
                                  build_lc_curated(l, info["word_ids"]))
            for l, info in rp_backfill:
                insert_rp_curated(cur, info["roleplay_id"], build_rp_curated(l))

            # 3) Delete junk level (only if verified empty above).
            if args.delete_junk_level is not None:
                cur.execute('DELETE FROM learning_level WHERE id=%s', (args.delete_junk_level,))
                print(f"  [junk-level] deleted id={args.delete_junk_level}")

            print(f"\n[apply] inserted {inserted_count} lessons; "
                  f"lc_curated +{inserted_count + len(lc_backfill)}, "
                  f"rp_curated +{inserted_count + len(rp_backfill)}")
        conn.commit()
        print("[apply] COMMIT done")

    flush_redis()
    print("\n=== Sync complete ===")
    return 0


def flush_redis() -> None:
    host = os.environ.get("REDIS_HOST")
    if not host:
        print("[redis] REDIS_HOST not set — skip flush", file=sys.stderr)
        return
    try:
        import redis  # type: ignore
    except ImportError:
        print("[redis] redis pkg missing — skip flush", file=sys.stderr)
        return
    r = redis.Redis(host=host, port=int(os.environ.get("REDIS_PORT", "6379")),
                    password=os.environ.get("REDIS_PASSWORD"), db=0)
    r.flushdb()
    print("[redis] FLUSHDB done", file=sys.stderr)


if __name__ == "__main__":
    sys.exit(main())
