"""DB persistence layer for Tab 1 Learning agent.

Writes to:
- user_progress_history (1 row / lesson session)
- user_progress_learning_lesson_history (N rows / turn) — its id = progressId
- evaluation_histories (1 row / pronunciation eval)

Refer docs/AGENT_CONTRACT.md §5.

Also invalidates the backend's Redis cache for learning lists / resume /
history-summary so iOS sees fresh progress numbers immediately after the
agent persists state (otherwise the unit-list endpoint returns a cached
0% snapshot from before the session started).
"""

from __future__ import annotations

import json
import logging
import os
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

log = logging.getLogger("agent.progress")


# ── Optional Redis cache invalidation ───────────────────────────────────────
_REDIS_CLIENT: Any = None
_REDIS_DISABLED: bool = False


def _redis_client():
    """Lazy-built Redis client. Returns None if Redis isn't reachable / no env."""
    global _REDIS_CLIENT, _REDIS_DISABLED
    if _REDIS_DISABLED:
        return None
    if _REDIS_CLIENT is not None:
        return _REDIS_CLIENT
    host = os.environ.get("REDIS_HOST")
    if not host:
        _REDIS_DISABLED = True
        return None
    try:
        import redis  # type: ignore
        _REDIS_CLIENT = redis.Redis(
            host=host,
            port=int(os.environ.get("REDIS_PORT", "6379")),
            password=os.environ.get("REDIS_PASSWORD") or None,
            db=int(os.environ.get("REDIS_DB", "0")),
            decode_responses=False,
        )
        # Sanity ping; disable on failure so we don't retry every call.
        _REDIS_CLIENT.ping()
        return _REDIS_CLIENT
    except Exception as e:  # noqa: BLE001
        log.warning("Redis cache disabled (init failed): %s", e)
        _REDIS_DISABLED = True
        _REDIS_CLIENT = None
        return None


def invalidate_learning_cache(user_id: str, lesson_id: int) -> None:
    """Delete the backend's cached lesson list / resume / history for this
    user (so the next iOS GET /learning sees fresh progress %).

    Mirrors `CacheInvalidationService.invalidateLearning(userId, lessonId)`
    + `invalidateLessonHistory(userId, lessonId)` from the backend.
    """
    r = _redis_client()
    if r is None:
        return
    try:
        # Exact keys (per cache-key.registry.ts).
        keys = [
            f"cache:learning_lesson:{lesson_id}",
            f"cache:learning_resume:{user_id}:{lesson_id}",
            f"cache:lesson_history:{user_id}:{lesson_id}",
            f"cache:progress_evaluation:{user_id}",
            f"cache:progress_path_evaluation:{user_id}",
        ]
        r.delete(*keys)
        # Pattern-based — list views per user.
        for pattern in (
            "cache:learning:list:*",
            "cache:learning_structure:*",
            f"cache:lesson_history:list:{user_id}:*",
        ):
            cursor = 0
            while True:
                cursor, batch = r.scan(cursor=cursor, match=pattern, count=200)
                if batch:
                    r.delete(*batch)
                if cursor == 0:
                    break
    except Exception as e:  # noqa: BLE001
        log.warning("invalidate_learning_cache failed: %s", e)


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


# --- user_progress_history ---

def get_or_create_progress_history(
    cfg: DbConfig,
    *,
    user_id: str,
    lesson_id: int,
    native_language: str = "vi",
    total_steps: int = 0,
) -> dict[str, Any]:
    """Find latest open progress_history for user+lesson or create new.

    Defensive against duplicates: if multiple rows exist for the same
    (user, lesson), keep the most-progressed-or-most-recent one and DELETE
    the rest (with their child turn history). This prevents the lesson
    list's `ORDER BY updatedAt DESC LIMIT 1` from picking a stale 0% row
    while the real progress lives in a sibling row.
    """
    with _cursor(cfg) as cur:
        # 1. Find all candidates (open sessions for this user+lesson).
        cur.execute(
            """
            SELECT id, "stepCurrent", "completionStatus", "agentState",
                   "totalSteps", "completionPercentage", "createdAt"
            FROM user_progress_history
            WHERE "userId" = %s AND "lessonId" = %s
              AND (COALESCE("completionStatus", false) = false)
            ORDER BY "completionPercentage" DESC, "createdAt" DESC
            """,
            (user_id, lesson_id),
        )
        rows = cur.fetchall()

        if rows:
            keep = rows[0]
            # Dedupe: any other rows for this user+lesson are leftovers
            # (e.g. backend reset only cleared the first row, or a previous
            # bug created duplicates). Delete their children + the parents.
            dupes = [r["id"] for r in rows[1:]]
            if dupes:
                log.warning(
                    "Dedupe: deleting %d stale user_progress_history rows for "
                    "user=%s lesson=%s (keeping id=%s)",
                    len(dupes), user_id, lesson_id, keep["id"],
                )
                cur.execute(
                    """
                    DELETE FROM user_progress_learning_lesson_history
                    WHERE "userProgressHistoryId" = ANY(%s)
                    """,
                    (dupes,),
                )
                cur.execute(
                    "DELETE FROM user_progress_history WHERE id = ANY(%s)",
                    (dupes,),
                )

            # Detect a reset that left the row intact but cleared children.
            # If child count == 0 and we still have agentState, clear it so
            # the agent starts the lesson from step 1.
            cur.execute(
                """
                SELECT COUNT(*) AS cnt
                FROM user_progress_learning_lesson_history
                WHERE "userProgressHistoryId" = %s
                """,
                (keep["id"],),
            )
            child_count = cur.fetchone()["cnt"]
            if child_count == 0 and keep.get("agentState") is not None:
                log.info(
                    "Reset detected for lesson %s user %s — clearing agentState",
                    lesson_id, user_id,
                )
                cur.execute(
                    """
                    UPDATE user_progress_history
                    SET "agentState" = NULL,
                        "stepCurrent" = 0,
                        "completedSteps" = 0,
                        "completionPercentage" = 0
                    WHERE id = %s
                    """,
                    (keep["id"],),
                )
                keep["agentState"] = None
                keep["stepCurrent"] = 0
                keep["completionPercentage"] = 0
            return keep

        cur.execute(
            """
            INSERT INTO user_progress_history
              ("userId", "lessonId", "nativeLanguage", "language",
               "stepCurrent", status, "completionStatus", "completedSteps", "totalSteps",
               "completionPercentage", "createdAt")
            VALUES (%s, %s, %s, 'en', 0, false, false, 0, %s, 0, NOW())
            RETURNING id, "stepCurrent", "completionStatus", "agentState", "totalSteps"
            """,
            (user_id, lesson_id, native_language, total_steps),
        )
        return cur.fetchone()


def update_progress_history(
    cfg: DbConfig,
    *,
    progress_history_id: int,
    step_current: int,
    completed_steps: int,
    total_steps: int,
    completion_percentage: int,
    completion_status: bool = False,
    agent_state: dict[str, Any] | None = None,
) -> None:
    with _cursor(cfg) as cur:
        cur.execute(
            """
            UPDATE user_progress_history SET
              "stepCurrent" = %s,
              "completedSteps" = %s,
              "totalSteps" = %s,
              "completionPercentage" = %s,
              "completionStatus" = %s,
              status = %s,
              "agentState" = %s,
              "updatedAt" = NOW()
            WHERE id = %s
            """,
            (
                step_current,
                completed_steps,
                total_steps,
                completion_percentage,
                completion_status,
                completion_status,
                Jsonb(agent_state) if agent_state is not None else None,
                progress_history_id,
            ),
        )


# --- user_progress_learning_lesson_history ---

def insert_lesson_turn(
    cfg: DbConfig,
    *,
    user_progress_history_id: int,
    step: int,
    text: str,
    user_type: str,  # "user" | "ai"
    step_type: str | None,
    word: str | None = None,
    voice_url: str | None = None,
    is_correct: bool | None = None,
    ai_feedback: str | None = None,
    evaluation_history_id: str | None = None,
    metadata_extra: dict[str, Any] | None = None,
    sequence: int = 0,
) -> int:
    """Return the new row id (= progressId for lesson.progress event)."""
    metadata = {
        "stepType": step_type,
        **(metadata_extra or {}),
    }
    with _cursor(cfg) as cur:
        cur.execute(
            """
            INSERT INTO user_progress_learning_lesson_history
              ("userProgressHistoryId", step, text, "userType",
               "isCorrect", "aiFeedback",
               "evaluationHistoryId", word, "voiceUrl",
               metadata, sequence)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                user_progress_history_id,
                step,
                text,
                user_type,
                is_correct,
                ai_feedback,
                evaluation_history_id,
                word,
                voice_url,
                Jsonb(metadata),
                sequence,
            ),
        )
        return cur.fetchone()["id"]


def attach_evaluation_to_turn(
    cfg: DbConfig,
    *,
    progress_id: int,
    evaluation_history_id: str,
) -> None:
    with _cursor(cfg) as cur:
        cur.execute(
            """
            UPDATE user_progress_learning_lesson_history
            SET "evaluationHistoryId" = %s
            WHERE id = %s
            """,
            (evaluation_history_id, progress_id),
        )


# --- evaluation_histories ---

def insert_evaluation_history(
    cfg: DbConfig,
    *,
    user_id: str,
    lesson_id: int,
    step_type: str | None,  # 'vocabulary' | 'grammar' | 'blank' | None
    evaluation_type: str = "LEARNING",  # LEARNING | SPEAK | ROLEPLAY
    mode: str = "SCRIPTED",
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
    """Return uuid string (= evaluationHistoryId)."""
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
