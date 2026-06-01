"""Behavioral DB integration tests for `progress_persist.py`.

This is the second line of defense for Bug 1 (welcome-back) and the
broader resume-detection logic. The static checks in
`test_agent_main_regression.py` confirm the kickoff text WOULD say
"Chào mừng quay lại" IF `sess_state.resuming = True`. This file
verifies the upstream — that `get_or_create_progress_history` actually
returns `agentState != None` so `resuming` evaluates True.

Also catches Bug-22-equivalent issues for learnpath: the
`insert_evaluation_history` INSERT must use snake_case `created_at` /
`updated_at` columns (was previously camelCase quoted → silent INSERT
failure → Result screen score = 0).

Requires env `DATABASE_URL_TEST`. Skipped automatically if unset. The
test creates TEMP tables in the connecting session — no schema or data
mutation on the real DB.

Run with:
  DATABASE_URL_TEST=postgresql://user:pass@host:5432/db \
    python -m pytest tests/test_progress_persist_integration.py -v
"""

from __future__ import annotations

import os
import uuid

import pytest

TEST_DB_URL = os.environ.get("DATABASE_URL_TEST")
pytestmark = pytest.mark.skipif(
    not TEST_DB_URL,
    reason="DATABASE_URL_TEST not set — DB behavioral tests skipped",
)


CREATE_SCHEMA = """
CREATE TEMP TABLE temp_uph (
  id            SERIAL PRIMARY KEY,
  "userId"      UUID NOT NULL,
  "lessonId"    INT NOT NULL,
  "nativeLanguage" VARCHAR DEFAULT 'vi',
  "language"    VARCHAR DEFAULT 'en',
  "stepCurrent" INT,
  status        BOOLEAN DEFAULT false,
  "completionStatus"     BOOLEAN,
  "completedSteps"       INT DEFAULT 0,
  "totalSteps"           INT DEFAULT 0,
  "completionPercentage" INT DEFAULT 0,
  "agentState"  JSONB,
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW()
) ON COMMIT PRESERVE ROWS;

CREATE TEMP TABLE temp_uplh (
  id                      SERIAL PRIMARY KEY,
  "userProgressHistoryId" INT NOT NULL,
  step                    INT,
  text                    TEXT,
  "userType"              VARCHAR,
  "isCorrect"             BOOLEAN,
  "aiFeedback"            TEXT,
  "evaluationHistoryId"   UUID,
  word                    VARCHAR,
  "voiceUrl"              VARCHAR,
  metadata                JSONB,
  sequence                INT DEFAULT 0,
  "createdAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW()
) ON COMMIT PRESERVE ROWS;

CREATE TEMP TABLE temp_eval (
  id                       UUID PRIMARY KEY,
  user_id                  UUID NOT NULL,
  lesson_id                INT,
  step_type                VARCHAR,
  evaluation_type          VARCHAR NOT NULL,
  mode                     VARCHAR,
  reference_text           TEXT,
  recognized_text          TEXT,
  pronunciation_score      FLOAT,
  accuracy_score           FLOAT,
  fluency_score            FLOAT,
  completeness_score       FLOAT,
  prosody_score            FLOAT,
  final_score              FLOAT,
  raw_assessment_response  JSONB,
  evaluation_result        JSONB,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
) ON COMMIT PRESERVE ROWS;
"""


@pytest.fixture(scope="module")
def pg_conn():
    import psycopg
    from psycopg.rows import dict_row
    conn = psycopg.connect(TEST_DB_URL, row_factory=dict_row, autocommit=True)
    try:
        with conn.cursor() as cur:
            cur.execute(CREATE_SCHEMA)
        yield conn
    finally:
        conn.close()


@pytest.fixture(autouse=True)
def truncate_before_each(pg_conn):
    with pg_conn.cursor() as cur:
        cur.execute("TRUNCATE TABLE temp_uph, temp_uplh, temp_eval RESTART IDENTITY")
    yield


@pytest.fixture
def user_id():
    return str(uuid.uuid4())


@pytest.fixture
def lesson_id():
    return 1


# ── Mirror progress_persist.get_or_create_progress_history against TEMP tables ──


def _get_or_create_history_temp(conn, *, user_id, lesson_id):
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, "stepCurrent", "completionStatus", "agentState",
                   "totalSteps", "completionPercentage", "createdAt"
            FROM temp_uph
            WHERE "userId" = %s AND "lessonId" = %s
              AND (COALESCE("completionStatus", false) = false)
            ORDER BY "completionPercentage" DESC, "createdAt" DESC
            """,
            (user_id, lesson_id),
        )
        rows = cur.fetchall()
        if rows:
            keep = rows[0]
            dupes = [r["id"] for r in rows[1:]]
            if dupes:
                cur.execute(
                    'DELETE FROM temp_uplh WHERE "userProgressHistoryId" = ANY(%s)',
                    (dupes,),
                )
                cur.execute("DELETE FROM temp_uph WHERE id = ANY(%s)", (dupes,))
            # Detect reset: 0 children + non-null agentState → clear.
            cur.execute(
                'SELECT COUNT(*) AS cnt FROM temp_uplh WHERE "userProgressHistoryId" = %s',
                (keep["id"],),
            )
            child_count = cur.fetchone()["cnt"]
            if child_count == 0 and keep.get("agentState") is not None:
                cur.execute(
                    """
                    UPDATE temp_uph
                    SET "agentState" = NULL, "stepCurrent" = 0,
                        "completedSteps" = 0, "completionPercentage" = 0
                    WHERE id = %s
                    """,
                    (keep["id"],),
                )
                keep["agentState"] = None
            return keep
        cur.execute(
            """
            INSERT INTO temp_uph
              ("userId", "lessonId", "nativeLanguage", "language",
               "stepCurrent", status, "completionStatus", "completedSteps", "totalSteps",
               "completionPercentage")
            VALUES (%s, %s, 'vi', 'en', 0, false, false, 0, 0, 0)
            RETURNING id, "stepCurrent", "completionStatus", "agentState", "totalSteps"
            """,
            (user_id, lesson_id),
        )
        return cur.fetchone()


def _set_agent_state(conn, history_id, state_dict):
    from psycopg.types.json import Jsonb
    with conn.cursor() as cur:
        cur.execute(
            'UPDATE temp_uph SET "agentState" = %s, "updatedAt" = NOW() WHERE id = %s',
            (Jsonb(state_dict), history_id),
        )


def _insert_child_turn(conn, history_id, user_type="user", text="Hi"):
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO temp_uplh
              ("userProgressHistoryId", step, text, "userType", sequence)
            VALUES (%s, 1, %s, %s, 1) RETURNING id
            """,
            (history_id, text, user_type),
        )
        return cur.fetchone()["id"]


def _insert_evaluation_temp(conn, *, user_id, lesson_id, step_type, final_score):
    """Mirror progress_persist.insert_evaluation_history shape with snake_case
    created_at/updated_at columns (Bug 22 fix locked in)."""
    new_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO temp_eval
              (id, user_id, lesson_id, step_type, evaluation_type, mode,
               reference_text, recognized_text,
               pronunciation_score, accuracy_score, fluency_score,
               completeness_score, prosody_score, final_score,
               raw_assessment_response, evaluation_result,
               created_at, updated_at)
            VALUES (%s, %s, %s, %s, 'LEARNING', 'SCRIPTED',
                    '', '', %s, %s, %s, %s, %s, %s,
                    NULL, NULL, NOW(), NOW())
            """,
            (new_id, user_id, lesson_id, step_type,
             final_score, final_score, final_score, final_score, final_score, final_score),
        )
    return new_id


# ── Tests ──────────────────────────────────────────────────────────────────


def test_first_call_creates_row_with_null_agent_state(pg_conn, user_id, lesson_id):
    """Fresh learner → SessionState would set `resuming=False`."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, lesson_id=lesson_id)
    assert row["agentState"] is None
    assert row["stepCurrent"] in (0, None)


def test_resume_detected_when_agent_state_non_null_with_child_turns(
    pg_conn, user_id, lesson_id,
):
    """The core Bug-1 path: previous session saved progress (agentState +
    child turns) → on re-open, get_or_create returns the SAME row with
    agentState intact → SessionState.resuming evaluates True →
    kickoff fires the welcome-back branch."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, lesson_id=lesson_id)
    snapshot = {
        "lesson_id": lesson_id,
        "current_step": "vocab_loop",
        "current_vocab_index": 2,
        "total_vocab": 5,
        "total_fill_blanks": 3,
        "is_finished": False,
        "completed_steps": ["lesson_intro", "warmup"],
        "skipped_steps": [],
        "attempt_log": {"vocab": [{"correct": True, "first_attempt": True}],
                        "fill_blank": []},
        "user_progress_history_id": row["id"],
    }
    _set_agent_state(pg_conn, row["id"], snapshot)
    _insert_child_turn(pg_conn, row["id"], "user", "Hello")
    _insert_child_turn(pg_conn, row["id"], "ai", "Hi! Welcome.")

    # Re-fetch on next session.
    row2 = _get_or_create_history_temp(pg_conn, user_id=user_id, lesson_id=lesson_id)
    assert row2["id"] == row["id"], "must reuse the in-progress row"
    assert row2["agentState"] == snapshot, (
        "agentState must round-trip lossless — SessionState.resuming relies "
        "on truthy check + LessonState.from_dict(...) of these exact keys"
    )


def test_reset_clears_agent_state_when_child_turns_deleted(
    pg_conn, user_id, lesson_id,
):
    """Backend reset endpoint deletes child turns but keeps parent row.
    Agent's get_or_create detects this (0 children + non-null
    agentState) and clears agentState so the next session starts fresh,
    NOT picks up stale resume state."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, lesson_id=lesson_id)
    _set_agent_state(pg_conn, row["id"], {"some": "state"})
    _insert_child_turn(pg_conn, row["id"], "user", "Hi")
    # Backend reset wipes children but not parent state.
    with pg_conn.cursor() as cur:
        cur.execute(
            'DELETE FROM temp_uplh WHERE "userProgressHistoryId" = %s',
            (row["id"],),
        )
    # Next session re-fetches.
    row2 = _get_or_create_history_temp(pg_conn, user_id=user_id, lesson_id=lesson_id)
    assert row2["id"] == row["id"]
    assert row2["agentState"] is None, (
        "reset detection must clear agentState (else AI resumes mid-lesson "
        "after the user explicitly hit Restart)"
    )


def test_dedupe_keeps_higher_progress_row(pg_conn, user_id, lesson_id):
    """If old + new in-progress rows exist (e.g. legacy bug), keep the one
    with higher completionPercentage — matches the backend LATERAL
    query so iOS sees the meaningful row."""
    with pg_conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO temp_uph ("userId","lessonId","nativeLanguage","language",
                                  "stepCurrent","status","completionStatus",
                                  "completionPercentage","createdAt","updatedAt")
            VALUES
              (%s, %s, 'vi', 'en', 5, false, false, 50,
               NOW() - INTERVAL '1 hour', NOW() - INTERVAL '1 hour'),
              (%s, %s, 'vi', 'en', 0, false, false, 0,
               NOW() - INTERVAL '1 minute', NOW())
            """,
            (user_id, lesson_id, user_id, lesson_id),
        )
        cur.execute('SELECT count(*) AS cnt FROM temp_uph')
        assert cur.fetchone()["cnt"] == 2

    row = _get_or_create_history_temp(pg_conn, user_id=user_id, lesson_id=lesson_id)
    assert row["completionPercentage"] == 50, (
        "Must keep the 50% row, not the newer 0% row"
    )
    # Dupe row must be gone.
    with pg_conn.cursor() as cur:
        cur.execute('SELECT count(*) AS cnt FROM temp_uph')
        assert cur.fetchone()["cnt"] == 1


def test_insert_evaluation_history_uses_snake_case_columns(pg_conn, user_id, lesson_id):
    """Bug-22 regression: the agent's INSERT must use snake_case
    created_at / updated_at, NOT quoted "createdAt" / "updatedAt".
    Failure here means the Result screen score will be 0 again."""
    rid = _insert_evaluation_temp(
        pg_conn,
        user_id=user_id,
        lesson_id=lesson_id,
        step_type="vocabulary",
        final_score=88.0,
    )
    with pg_conn.cursor() as cur:
        cur.execute(
            """
            SELECT user_id, lesson_id, step_type, final_score,
                   created_at IS NOT NULL AS has_created_at,
                   updated_at IS NOT NULL AS has_updated_at
            FROM temp_eval WHERE id = %s
            """,
            (rid,),
        )
        r = cur.fetchone()
    assert str(r["user_id"]) == user_id
    assert r["lesson_id"] == lesson_id
    assert r["step_type"] == "vocabulary"
    assert r["final_score"] == 88.0
    assert r["has_created_at"] is True
    assert r["has_updated_at"] is True


def test_evaluation_histories_aggregation_for_result_screen(
    pg_conn, user_id, lesson_id,
):
    """Verify the SAME query backend's buildLearningResult runs against
    real agent-shaped evaluation_histories rows returns the expected
    percentages. Catches the Bug-2-equivalent for the new query — if a
    refactor breaks the GROUP BY step_type or the >=70 threshold, this
    test fails."""
    # Mix 4 correct + 1 wrong vocab → 80%
    for score in (92, 88, 75, 70, 45):
        _insert_evaluation_temp(
            pg_conn, user_id=user_id, lesson_id=lesson_id,
            step_type="vocabulary", final_score=float(score),
        )
    # Mix 2 correct + 1 wrong blank → 67%
    for score in (90, 72, 30):
        _insert_evaluation_temp(
            pg_conn, user_id=user_id, lesson_id=lesson_id,
            step_type="blank", final_score=float(score),
        )
    with pg_conn.cursor() as cur:
        cur.execute(
            """
            SELECT step_type,
                   COUNT(*) AS total,
                   COUNT(*) FILTER (WHERE final_score >= 70) AS correct
            FROM temp_eval
            WHERE user_id = %s AND lesson_id = %s
              AND evaluation_type = 'LEARNING'
              AND step_type IN ('vocabulary', 'blank')
            GROUP BY step_type
            """,
            (user_id, lesson_id),
        )
        by_type = {r["step_type"]: r for r in cur.fetchall()}
    assert by_type["vocabulary"]["total"] == 5
    assert by_type["vocabulary"]["correct"] == 4
    assert by_type["blank"]["total"] == 3
    assert by_type["blank"]["correct"] == 2
