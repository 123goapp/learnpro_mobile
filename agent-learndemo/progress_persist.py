"""DB persistence layer for the Demo Learning ("Học thử") agent.

The demo is a STANDALONE trial right after Survey: there is NO lesson row,
NO `user_progress_history`, NO resume. The agent only writes per-utterance
pronunciation scores into `evaluation_histories` with:

    evaluation_type = "DEMO"
    lesson_id       = 0
    mode            = "UNSCRIPTED"   (free-form speech, like the demo REST path)

The backend's `getDemoResult(userId)` (`lessons.service.ts`) reads exactly
these rows (WHERE evaluation_type = 'DEMO'), aggregates finalScore /
fluencyScore / pronunciationScore / prosodyScore / completenessScore, caches
the result, then DELETES the rows. So this module is intentionally a slim
subset of the LearnPath `progress_persist.py` — only `DbConfig` +
`insert_evaluation_history`.
"""

from __future__ import annotations

import logging
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

log = logging.getLogger("agent.progress")


@dataclass(frozen=True)
class DbConfig:
    host: str
    port: int
    dbname: str
    user: str
    password: str


def _dsn(cfg: DbConfig) -> str:
    return (
        f"host={cfg.host} port={cfg.port} dbname={cfg.dbname} "
        f"user={cfg.user} password={cfg.password}"
    )


@contextmanager
def _cursor(cfg: DbConfig) -> Iterator[psycopg.Cursor]:
    with psycopg.connect(_dsn(cfg), row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            yield cur
        conn.commit()


def insert_evaluation_history(
    cfg: DbConfig,
    *,
    user_id: str,
    lesson_id: int = 0,
    step_type: str | None = None,
    evaluation_type: str = "DEMO",
    mode: str = "UNSCRIPTED",
    reference_text: str,
    recognized_text: str | None,
    pronunciation_score: float | None,
    accuracy_score: float | None,
    fluency_score: float | None,
    completeness_score: float | None,
    prosody_score: float | None,
    final_score: float | None,
    raw_assessment_response: dict[str, Any] | None,
    evaluation_result: dict[str, Any] | None = None,
) -> str:
    """Insert one DEMO evaluation row. Returns the uuid string."""
    new_id = str(uuid.uuid4())
    with _cursor(cfg) as cur:
        cur.execute(
            """
            INSERT INTO evaluation_histories
              (id, user_id, lesson_id, step_type, evaluation_type, mode,
               reference_text, recognized_text,
               pronunciation_score, accuracy_score, fluency_score,
               completeness_score, prosody_score, final_score,
               raw_assessment_response, evaluation_result,
               created_at, updated_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s,
                    %s, %s, NOW(), NOW())
            """,
            (
                new_id,
                user_id,
                lesson_id,
                step_type,
                evaluation_type,
                mode,
                reference_text,
                recognized_text,
                pronunciation_score,
                accuracy_score,
                fluency_score,
                completeness_score,
                prosody_score,
                final_score,
                Jsonb(raw_assessment_response) if raw_assessment_response else None,
                Jsonb(evaluation_result) if evaluation_result else None,
            ),
        )
    return new_id
