"""DB helper for pre-gen scripts (psycopg3).

Reads PG connection from env. Provides simple cursor context.
"""

import os
from contextlib import contextmanager
from typing import Iterator

import psycopg
from psycopg.rows import dict_row


def get_dsn() -> str:
    return (
        f"host={os.environ['DB_HOST']} "
        f"port={os.environ.get('DB_PORT', '5432')} "
        f"dbname={os.environ['DB_NAME']} "
        f"user={os.environ['DB_USER']} "
        f"password={os.environ['DB_PASSWORD']}"
    )


@contextmanager
def cursor() -> Iterator[psycopg.Cursor]:
    with psycopg.connect(get_dsn(), row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            yield cur
        conn.commit()


def fetch_all_lessons():
    """Return list of lessons with their contents/words/grammarPoints."""
    with cursor() as cur:
        cur.execute(
            """
            SELECT l.id            AS "lessonId",
                   l.title         AS "title",
                   l.type          AS "type",
                   l.level         AS "level",
                   l."order"       AS "order"
            FROM learning_lesson l
            ORDER BY l.level, l."order"
            """
        )
        lessons = cur.fetchall()

        for lesson in lessons:
            cur.execute(
                """
                SELECT c.id    AS "contentId",
                       c.title AS "title",
                       c.description AS "description"
                FROM learning_content c
                WHERE c."lessonId" = %s
                ORDER BY c.id
                """,
                (lesson["lessonId"],),
            )
            contents = cur.fetchall()
            for content in contents:
                cur.execute(
                    """
                    SELECT w.id   AS "wordId",
                           w.text AS "text",
                           w.ipa  AS "ipa",
                           w.meaning AS "meaning"
                    FROM learning_word w
                    WHERE w."contentId" = %s
                    ORDER BY w.id
                    """,
                    (content["contentId"],),
                )
                content["words"] = cur.fetchall()
                cur.execute(
                    """
                    SELECT g.id           AS "grammarPointId",
                           g."grammarPoint" AS "grammarPoint",
                           g.example      AS "example"
                    FROM learning_grammar_point g
                    WHERE g."contentId" = %s
                    ORDER BY g.id
                    """,
                    (content["contentId"],),
                )
                content["grammarPoints"] = cur.fetchall()
            lesson["contents"] = contents
        return lessons


def fetch_roleplays_typed(type_learning: str = "ROLEPLAY"):
    """Return list of roleplays of given typeLearning with tasks."""
    with cursor() as cur:
        cur.execute(
            """
            SELECT id, name, scenario, description, "subTheme",
                   "keyVocabularies", "levelId", "scenarioTag",
                   "openingLine", "typeLearning",
                   "roleLearner", "roleAI"
            FROM roleplay
            WHERE "typeLearning" = %s
            ORDER BY "levelId" NULLS LAST, id
            """,
            (type_learning,),
        )
        roleplays = cur.fetchall()
        for rp in roleplays:
            cur.execute(
                """
                SELECT id, "taskOrder", title, content, example
                FROM roleplay_task
                WHERE "roleplayId" = %s
                ORDER BY "taskOrder"
                """,
                (rp["id"],),
            )
            rp["tasks"] = cur.fetchall()
        return roleplays


def upsert_learning_curated(
    lesson_id: int,
    fill_blank: list,
    warmup: dict,
    vocab_notes: dict,
    grammar_ext: dict,
):
    with cursor() as cur:
        cur.execute(
            """
            INSERT INTO learning_content_curated
              ("lessonId", "fillBlankQuestions", "warmupScript",
               "vocabTeachingNotes", "grammarExamplesExtended")
            VALUES (%s, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb)
            ON CONFLICT ("lessonId") DO UPDATE SET
              "fillBlankQuestions" = EXCLUDED."fillBlankQuestions",
              "warmupScript" = EXCLUDED."warmupScript",
              "vocabTeachingNotes" = EXCLUDED."vocabTeachingNotes",
              "grammarExamplesExtended" = EXCLUDED."grammarExamplesExtended",
              "updatedAt" = NOW()
            """,
            (
                lesson_id,
                psycopg.types.json.Jsonb(fill_blank),
                psycopg.types.json.Jsonb(warmup),
                psycopg.types.json.Jsonb(vocab_notes),
                psycopg.types.json.Jsonb(grammar_ext),
            ),
        )


def upsert_roleplay_curated(
    roleplay_id: int,
    task_hints: dict,
    opening_variants: list,
    success_criteria: dict,
):
    with cursor() as cur:
        cur.execute(
            """
            INSERT INTO roleplay_curated
              ("roleplayId", "taskHints", "openingVariants", "successCriteria")
            VALUES (%s, %s::jsonb, %s::jsonb, %s::jsonb)
            ON CONFLICT ("roleplayId") DO UPDATE SET
              "taskHints" = EXCLUDED."taskHints",
              "openingVariants" = EXCLUDED."openingVariants",
              "successCriteria" = EXCLUDED."successCriteria",
              "updatedAt" = NOW()
            """,
            (
                roleplay_id,
                psycopg.types.json.Jsonb(task_hints),
                psycopg.types.json.Jsonb(opening_variants),
                psycopg.types.json.Jsonb(success_criteria),
            ),
        )
