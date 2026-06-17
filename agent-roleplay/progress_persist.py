"""DB persistence layer for RolePlay agent.

Writes to:
- history_roleplay_livekit (1 row / session)  — agentState JSONB for resume
- progress_roleplay_livekit (N rows / turn)
- evaluation_histories (when pronunciation scored)

Refer docs/AGENT_CONTRACT.md §5.4–§5.5.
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


# --- history_roleplay_livekit ---

def get_or_create_history(
    cfg: DbConfig,
    *,
    user_id: str,
    roleplay_id: int,
) -> dict[str, Any]:
    with _cursor(cfg) as cur:
        cur.execute(
            """
            SELECT id, tasks, "completionStatus", "completionPercentage", "agentState"
            FROM history_roleplay_livekit
            WHERE "userId" = %s AND "roleplayId" = %s
              AND COALESCE("completionStatus", false) = false
            ORDER BY "createdAt" DESC
            LIMIT 1
            """,
            (user_id, roleplay_id),
        )
        row = cur.fetchone()
        if row:
            # Detect reset: progress_roleplay_livekit child rows deleted but
            # parent kept → agentState stale → clear it for fresh start.
            cur.execute(
                """
                SELECT COUNT(*) AS cnt
                FROM progress_roleplay_livekit
                WHERE "historyRoleplayId" = %s
                """,
                (row["id"],),
            )
            child_count = cur.fetchone()["cnt"]
            if child_count == 0 and row.get("agentState") is not None:
                log.info(
                    "Reset detected for roleplay %s user %s — clearing agentState",
                    roleplay_id, user_id,
                )
                cur.execute(
                    """
                    UPDATE history_roleplay_livekit
                    SET "agentState" = NULL,
                        tasks = ARRAY[]::int[],
                        "completionPercentage" = 0
                    WHERE id = %s
                    """,
                    (row["id"],),
                )
                row["agentState"] = None
                row["tasks"] = []
            return row

        cur.execute(
            """
            INSERT INTO history_roleplay_livekit
              ("userId", "roleplayId", tasks, "completionStatus",
               "completionPercentage", "createdAt", "updatedAt")
            VALUES (%s, %s, ARRAY[]::int[], false, 0, NOW(), NOW())
            RETURNING id, tasks, "completionStatus", "completionPercentage", "agentState"
            """,
            (user_id, roleplay_id),
        )
        return cur.fetchone()


def update_roleplay_feedback(
    cfg: DbConfig,
    *,
    history_id: int,
    feedback: dict[str, Any],
) -> None:
    """Persist the end_roleplay summary (highlights/errors/suggestions/scores).

    Stored in the additive `summaryFeedback` JSONB column so the backend's
    getRoleplayResult can serve the Result-screen feedback WITHOUT a second LLM
    call. Best-effort: a failure here must never block emitting lesson.completed.
    """
    with _cursor(cfg) as cur:
        cur.execute(
            """
            UPDATE history_roleplay_livekit SET
              "summaryFeedback" = %s,
              "updatedAt" = NOW()
            WHERE id = %s
            """,
            (Jsonb(feedback), history_id),
        )


def update_history(
    cfg: DbConfig,
    *,
    history_id: int,
    tasks: list[int],
    completion_status: bool,
    completion_percentage: int,
    agent_state: dict[str, Any] | None = None,
) -> None:
    with _cursor(cfg) as cur:
        cur.execute(
            """
            UPDATE history_roleplay_livekit SET
              tasks = %s,
              "completionStatus" = %s,
              "completionPercentage" = %s,
              "agentState" = %s,
              "updatedAt" = NOW()
            WHERE id = %s
            """,
            (
                tasks,
                completion_status,
                completion_percentage,
                Jsonb(agent_state) if agent_state is not None else None,
                history_id,
            ),
        )


# --- progress_roleplay_livekit ---

def insert_progress(
    cfg: DbConfig,
    *,
    history_id: int,
    task: int | None,
    user_type: str,  # "user" | "ai"
    text: str,
    is_correct: bool | None = None,
    is_improve: bool | None = None,
    improved_sentence: str | None = None,
    explanation: str | None = None,
    evaluation_history_id: str | None = None,
    sequence: int = 0,
) -> int:
    with _cursor(cfg) as cur:
        cur.execute(
            """
            INSERT INTO progress_roleplay_livekit
              ("historyRoleplayId", task, "userType", text,
               "isCorrect", "isImprove", improved_sentence, explanation,
               "evaluationHistoryId", sequence)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                history_id,
                task,
                user_type,
                text,
                is_correct,
                is_improve,
                improved_sentence,
                explanation,
                evaluation_history_id,
                sequence,
            ),
        )
        return cur.fetchone()["id"]


def get_recent_turns(
    cfg: DbConfig,
    *,
    history_id: int,
    limit: int = 20,
) -> list[dict]:
    """Last `limit` conversation turns of a roleplay history row, oldest→newest.

    Used on RESUME so the agent can hand the PRIOR DIALOGUE to the LLM. The
    agent otherwise only restores task progress (agentState) — the LLM has no
    memory of what was actually said, so it cannot continue the right content
    (names/details the learner shared). Mirrors the Freetalk recent-message
    approach. Best-effort: returns [] on any issue (caller guards).
    """
    with _cursor(cfg) as cur:
        cur.execute(
            """
            SELECT "userType", text, sequence
            FROM progress_roleplay_livekit
            WHERE "historyRoleplayId" = %s
              AND COALESCE(TRIM(text), '') <> ''
            ORDER BY sequence DESC, id DESC
            LIMIT %s
            """,
            (history_id, limit),
        )
        rows = cur.fetchall()
    rows.reverse()  # chronological (oldest → newest)
    return [
        {"userType": r["userType"], "text": (r["text"] or "").strip()}
        for r in rows
    ]


# --- evaluation_histories ---

def insert_evaluation_history(
    cfg: DbConfig,
    *,
    user_id: str,
    roleplay_id: int,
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
            VALUES (%s, %s, %s, NULL, 'ROLEPLAY', 'UNSCRIPTED',
                    %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, NOW(), NOW())
            """,
            (
                new_id,
                user_id,
                roleplay_id,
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
