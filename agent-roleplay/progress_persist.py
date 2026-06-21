"""DB persistence layer for RolePlay agent.

Writes to:
- history_roleplay_livekit (1 row / session)  — agentState JSONB for resume
- progress_roleplay_livekit (N rows / turn)
- evaluation_histories (when pronunciation scored)

Refer docs/AGENT_CONTRACT.md §5.4–§5.5.
"""

from __future__ import annotations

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
# RolePlay is the LAST of a LearnPath lesson's three tabs (Learning + Speak +
# RolePlay), so finishing it is what flips the lesson to "Done". The agent
# writes `history_roleplay_livekit.completionStatus` straight to Postgres
# (bypassing the backend), so the backend's cached Home list stays stale until
# its TTL unless we evict it here — mirrors `agent-learnpath`.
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


def invalidate_learning_cache(user_id: str, lesson_id: int | None = None) -> None:
    """Evict the backend's cached LearnPath Home list (+ per-user progress /
    lesson-history snapshots) the instant a RolePlay session completes.

    A LearnPath lesson is only "Done" when all THREE tabs reach 100%, and
    RolePlay is the LAST tab. `findAllLevel` (GET /learning, what the Home reads)
    caches its whole response under `cache:learning:list:*` for ~5 min, so
    without this eviction the Home keeps showing the lesson as not-Done until the
    TTL expires. Mirrors `CacheInvalidationService.invalidateLearning`.

    `lesson_id` is the bundle id when known (clears the exact per-lesson keys);
    the RolePlay agent does not carry it, so the `cache:learning:list:*` sweep
    covers the Home list regardless of query variant. Best-effort — any failure
    is swallowed so it can never block emitting `lesson.completed`.
    """
    r = _redis_client()
    if r is None:
        return
    try:
        # User-scoped exact keys (Process-tab evaluation snapshots).
        keys = [
            f"cache:progress_evaluation:{user_id}",
            f"cache:progress_path_evaluation:{user_id}",
        ]
        if lesson_id is not None:
            keys += [
                f"cache:learning_lesson:{lesson_id}",
                f"cache:learning_resume:{user_id}:{lesson_id}",
                f"cache:lesson_history:{user_id}:{lesson_id}",
            ]
        r.delete(*keys)
        # Pattern sweeps. `cache:learning:list:*` is THE key the LearnPath Home
        # reads (findAllLevel, keyed by a per-query hash).
        swept = 0
        for pattern in (
            "cache:learning:list:*",
            f"cache:lesson_history:list:{user_id}:*",
        ):
            cursor = 0
            while True:
                cursor, batch = r.scan(cursor=cursor, match=pattern, count=200)
                if batch:
                    r.delete(*batch)
                    swept += len(batch)
                if cursor == 0:
                    break
        # Observability (bug 2026-06-21): log how many Home/learning-list keys were
        # actually swept, so a REAL completion is verifiable in the logs ("did the
        # Home cache get cleared the moment RolePlay went Done?"). swept=0 just means
        # nothing was cached at that instant (a later GET re-caches fresh = Done).
        log.info(
            "[cache] invalidate_learning_cache user=%s swept %d learning/history key(s)",
            user_id,
            swept,
        )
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


# --- history_roleplay_livekit ---

def get_or_create_history(
    cfg: DbConfig,
    *,
    user_id: str,
    roleplay_id: int,
) -> dict[str, Any]:
    with _cursor(cfg) as cur:
        # 1. Resume an IN-PROGRESS session (cs=false) first — highest priority.
        cur.execute(
            """
            SELECT id, tasks, "completionStatus", "completionPercentage",
                   "agentState", "summaryFeedback"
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

        # 2. No in-progress row, but if this roleplay was already COMPLETED,
        # return that row instead of starting a fresh attempt — so the agent
        # recognises it is done and RE-DELIVERS the completion (lesson.completed
        # → Result) rather than restarting from Task 1. Recovers bug 2026-06-20:
        # the learner backgrounded the app mid-summary, before the FE received
        # lesson.completed → the server-side completion DID run (completionStatus
        # =true + summaryFeedback persisted) but the FE never navigated to Result.
        # Re-practice goes through RESET (deletes the rows → no completed row →
        # the fresh INSERT below runs). See agent_main kickoff completed-branch.
        cur.execute(
            """
            SELECT id, tasks, "completionStatus", "completionPercentage",
                   "agentState", "summaryFeedback"
            FROM history_roleplay_livekit
            WHERE "userId" = %s AND "roleplayId" = %s
              AND "completionStatus" = true
            ORDER BY "createdAt" DESC
            LIMIT 1
            """,
            (user_id, roleplay_id),
        )
        done_row = cur.fetchone()
        if done_row:
            return done_row

        # 3. Truly fresh (first attempt, or post-reset) → create a new row.
        cur.execute(
            """
            INSERT INTO history_roleplay_livekit
              ("userId", "roleplayId", tasks, "completionStatus",
               "completionPercentage", "createdAt", "updatedAt")
            VALUES (%s, %s, ARRAY[]::int[], false, 0, NOW(), NOW())
            RETURNING id, tasks, "completionStatus", "completionPercentage",
                      "agentState", "summaryFeedback"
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


def get_max_sequence(cfg: DbConfig, history_id: int) -> int:
    """Highest `sequence` already persisted for this roleplay history row.

    On RESUME the agent reuses the SAME history row, so turn numbering must
    CONTINUE from here. Restarting at 0 would re-emit sequences the prior
    session already used → the FE (which sorts the RolePlay transcript by
    `sequence`, LessonDetailViewModel) interleaves old + new turns → the
    conversation looks jumbled / messages appear lost. Returns 0 when the row
    has no turns yet (fresh session, or a reset that cleared the children).
    Best-effort: returns 0 on any issue (caller guards).
    """
    with _cursor(cfg) as cur:
        cur.execute(
            """
            SELECT COALESCE(MAX(sequence), 0) AS max_seq
            FROM progress_roleplay_livekit
            WHERE "historyRoleplayId" = %s
            """,
            (history_id,),
        )
        row = cur.fetchone()
    return int(row["max_seq"]) if row and row.get("max_seq") is not None else 0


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
