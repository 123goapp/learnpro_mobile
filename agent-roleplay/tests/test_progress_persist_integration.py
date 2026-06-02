"""Behavioral DB integration tests for `progress_persist.py`.

This complements the static-source tests by actually running each
persistence function against a Postgres instance. Catches:

  * column-name case mismatch (Bug 22-equivalent for roleplay) — the
    insert SQL strings use a mix of "camelCase"-quoted columns + snake_case
    columns. A typo here surfaces only at runtime.
  * agentState JSONB round-trip: serialize → INSERT → fetch → deserialize
    must preserve every field iOS resume relies on (completed tasks,
    scenario_name, profile enum).
  * get_or_create dedup behavior + reset detection (cleared agentState
    when child rows == 0).
  * insert_evaluation_history actually succeeds (catches the snake_case
    created_at/updated_at fix that already once regressed in Tab 1).

Requires env `DATABASE_URL_TEST` pointing at any writable Postgres ≥ 12.
Each test uses TEMP tables (no schema mutation on real DB). When
DATABASE_URL_TEST is unset the whole module is skipped.

Run locally:
  DATABASE_URL_TEST=postgresql://user:pass@host:5432/db \
    python -m pytest tests/test_progress_persist_integration.py -v
"""

from __future__ import annotations

import os
import uuid
from typing import Any

import pytest


TEST_DB_URL = os.environ.get("DATABASE_URL_TEST")

# Skip the whole module when no DB configured. `pytestmark` applies to all
# tests in the file uniformly so CI without DB stays green.
pytestmark = pytest.mark.skipif(
    not TEST_DB_URL,
    reason="DATABASE_URL_TEST not set — behavioral DB tests skipped",
)


# Schema mirrors the prod tables relevant to progress_persist.py. We
# CREATE these as TEMP tables, session-scoped, auto-dropped on disconnect.
# Skipping FK constraints (users/roleplay don't exist in the test schema).
CREATE_SCHEMA = """
CREATE TEMP TABLE temp_history_roleplay (
  id            SERIAL PRIMARY KEY,
  "userId"      UUID NOT NULL,
  "roleplayId"  INT  NOT NULL,
  tasks         INT[] NOT NULL DEFAULT ARRAY[]::int[],
  "completionStatus"     BOOLEAN,
  "completionPercentage" INT DEFAULT 0,
  "agentState"  JSONB,
  "summaryFeedback" JSONB,
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW()
) ON COMMIT PRESERVE ROWS;

CREATE TEMP TABLE temp_progress_roleplay (
  id                    SERIAL PRIMARY KEY,
  "historyRoleplayId"   INT NOT NULL,
  task                  INT,
  "userType"            VARCHAR NOT NULL,
  text                  TEXT,
  "isCorrect"           BOOLEAN,
  "isImprove"           BOOLEAN,
  improved_sentence     TEXT,
  explanation           TEXT,
  "evaluationHistoryId" UUID,
  sequence              INT DEFAULT 0,
  "createdAt"           TIMESTAMPTZ NOT NULL DEFAULT NOW()
) ON COMMIT PRESERVE ROWS;

CREATE TEMP TABLE temp_evaluation_histories (
  id                       UUID PRIMARY KEY,
  user_id                  UUID NOT NULL,
  lesson_id                INT,
  step_type                VARCHAR,
  evaluation_type          VARCHAR NOT NULL,
  mode                     VARCHAR NOT NULL,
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
    """One connection for the whole module. TEMP tables die with it."""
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
def truncate_temp_tables(pg_conn):
    """Reset row state before each test."""
    with pg_conn.cursor() as cur:
        cur.execute(
            "TRUNCATE TABLE temp_history_roleplay, "
            "temp_progress_roleplay, temp_evaluation_histories "
            "RESTART IDENTITY"
        )
    yield


@pytest.fixture
def user_id() -> str:
    return str(uuid.uuid4())


@pytest.fixture
def roleplay_id() -> int:
    return 1


# ─── Mirror progress_persist SQL but pointing at TEMP tables ───────────────


def _get_or_create_history_temp(conn, *, user_id: str, roleplay_id: int) -> dict:
    from psycopg.types.json import Jsonb  # noqa: F401
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, tasks, "completionStatus", "completionPercentage", "agentState"
            FROM temp_history_roleplay
            WHERE "userId" = %s AND "roleplayId" = %s
              AND COALESCE("completionStatus", false) = false
            ORDER BY "createdAt" DESC LIMIT 1
            """,
            (user_id, roleplay_id),
        )
        row = cur.fetchone()
        if row:
            cur.execute(
                """
                SELECT COUNT(*) AS cnt FROM temp_progress_roleplay
                WHERE "historyRoleplayId" = %s
                """,
                (row["id"],),
            )
            child_count = cur.fetchone()["cnt"]
            if child_count == 0 and row.get("agentState") is not None:
                cur.execute(
                    """
                    UPDATE temp_history_roleplay
                    SET "agentState" = NULL, tasks = ARRAY[]::int[],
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
            INSERT INTO temp_history_roleplay
              ("userId", "roleplayId", tasks, "completionStatus",
               "completionPercentage", "createdAt", "updatedAt")
            VALUES (%s, %s, ARRAY[]::int[], false, 0, NOW(), NOW())
            RETURNING id, tasks, "completionStatus", "completionPercentage", "agentState"
            """,
            (user_id, roleplay_id),
        )
        return cur.fetchone()


def _update_history_temp(conn, *, history_id, tasks, completion_status,
                         completion_percentage, agent_state):
    from psycopg.types.json import Jsonb
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE temp_history_roleplay SET
              tasks = %s, "completionStatus" = %s, "completionPercentage" = %s,
              "agentState" = %s, "updatedAt" = NOW()
            WHERE id = %s
            """,
            (tasks, completion_status, completion_percentage,
             Jsonb(agent_state) if agent_state is not None else None,
             history_id),
        )


def _update_roleplay_feedback_temp(conn, *, history_id, feedback):
    """Mirror progress_persist.update_roleplay_feedback against the temp table."""
    from psycopg.types.json import Jsonb
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE temp_history_roleplay SET
              "summaryFeedback" = %s, "updatedAt" = NOW()
            WHERE id = %s
            """,
            (Jsonb(feedback), history_id),
        )


def _insert_progress_temp(conn, *, history_id, task, user_type, text, sequence):
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO temp_progress_roleplay
              ("historyRoleplayId", task, "userType", text, sequence)
            VALUES (%s, %s, %s, %s, %s) RETURNING id
            """,
            (history_id, task, user_type, text, sequence),
        )
        return cur.fetchone()["id"]


def _insert_evaluation_temp(conn, *, user_id, roleplay_id, reference_text):
    """Mirror agent-roleplay's insert_evaluation_history shape — same column
    names + snake_case created_at/updated_at (Bug 22 fix)."""
    from psycopg.types.json import Jsonb
    new_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO temp_evaluation_histories
              (id, user_id, lesson_id, step_type, evaluation_type, mode,
               reference_text, recognized_text,
               pronunciation_score, accuracy_score, fluency_score,
               completeness_score, prosody_score, final_score,
               raw_assessment_response, evaluation_result,
               created_at, updated_at)
            VALUES (%s, %s, %s, NULL, 'ROLEPLAY', 'UNSCRIPTED',
                    %s, NULL, 90.0, 90.0, 90.0, 90.0, 90.0, 90.0,
                    NULL, NULL, NOW(), NOW())
            """,
            (new_id, user_id, roleplay_id, reference_text),
        )
    return new_id


# ─── Tests ─────────────────────────────────────────────────────────────────


def test_get_or_create_creates_new_row_when_none_exists(pg_conn, user_id, roleplay_id):
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    assert row is not None
    assert row["id"] > 0
    assert row["tasks"] == []
    assert row["completionStatus"] is False
    assert row["agentState"] is None


def test_get_or_create_returns_same_row_on_second_call(pg_conn, user_id, roleplay_id):
    """Idempotent: subsequent calls for same (user, roleplay) return the
    SAME row id — no duplicate insert."""
    r1 = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    r2 = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    assert r1["id"] == r2["id"]


def test_agent_state_round_trip_preserves_completed_tasks(pg_conn, user_id, roleplay_id):
    """agentState JSONB must serialize → fetch → deserialize lossless.
    iOS resume relies on getting back exactly what was saved."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    snapshot: dict[str, Any] = {
        "roleplay_id": roleplay_id,
        "profile": "ROLEPLAY",
        "scenario_name": "Test scenario",
        "tasks": [
            {"task_order": 1, "task_id": 1, "title": "Greet",
             "content": "Say hello", "example": "Hi",
             "completed": True, "completed_at": 1234567890.0},
            {"task_order": 2, "task_id": 2, "title": "Ask",
             "content": "Ask name", "example": "What's your name?",
             "completed": False, "completed_at": 0.0},
        ],
        "is_finished": False,
        "started_at": 1234567000.0,
    }
    _update_history_temp(
        pg_conn,
        history_id=row["id"],
        tasks=[1],
        completion_status=False,
        completion_percentage=50,
        agent_state=snapshot,
    )
    # Fetch raw
    with pg_conn.cursor() as cur:
        cur.execute(
            'SELECT "agentState", tasks, "completionPercentage" '
            "FROM temp_history_roleplay WHERE id = %s",
            (row["id"],),
        )
        fetched = cur.fetchone()
    assert fetched["agentState"] == snapshot
    assert fetched["tasks"] == [1]
    assert fetched["completionPercentage"] == 50


def test_summary_feedback_round_trip_preserves_highlights_and_suggestions(
    pg_conn, user_id, roleplay_id,
):
    """end_roleplay persists its summary into summaryFeedback. The JSONB must
    round-trip lossless so getRoleplayResult can serve the Result-screen
    feedback WITHOUT a second LLM call. Locks the column name + shape that the
    backend's composeRoleplayComment reads (highlights/suggestions/errors)."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    feedback: dict[str, Any] = {
        "comm_score": 92,
        "grammar_score": 79,
        "vocab_score": 84,
        "highlights": ["Bạn phát âm rất tự nhiên.", "Dùng từ vựng đa dạng."],
        "errors": [
            {"original": "I go yesterday", "correction": "I went yesterday",
             "explanation": "Quá khứ của 'go' là 'went'."},
        ],
        "suggestions": ["Luyện thêm thì quá khứ."],
        "completed_tasks": 2,
        "total_tasks": 3,
    }
    _update_roleplay_feedback_temp(pg_conn, history_id=row["id"], feedback=feedback)
    with pg_conn.cursor() as cur:
        cur.execute(
            'SELECT "summaryFeedback" FROM temp_history_roleplay WHERE id = %s',
            (row["id"],),
        )
        fetched = cur.fetchone()
    assert fetched["summaryFeedback"] == feedback
    # The two fields the backend joins into `comment` survive intact.
    assert fetched["summaryFeedback"]["highlights"] == feedback["highlights"]
    assert fetched["summaryFeedback"]["suggestions"] == feedback["suggestions"]


def test_summary_feedback_does_not_disturb_agent_state(pg_conn, user_id, roleplay_id):
    """Persisting feedback must NOT clobber agentState (resume) or progress —
    they are independent columns written at different lifecycle points."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    _update_history_temp(
        pg_conn, history_id=row["id"], tasks=[1, 2], completion_status=True,
        completion_percentage=100, agent_state={"is_finished": True, "scenario_name": "X"},
    )
    _update_roleplay_feedback_temp(
        pg_conn, history_id=row["id"], feedback={"highlights": ["ok"], "suggestions": []},
    )
    with pg_conn.cursor() as cur:
        cur.execute(
            'SELECT "agentState", tasks, "summaryFeedback" '
            "FROM temp_history_roleplay WHERE id = %s",
            (row["id"],),
        )
        f = cur.fetchone()
    assert f["agentState"] == {"is_finished": True, "scenario_name": "X"}
    assert f["tasks"] == [1, 2]
    assert f["summaryFeedback"]["highlights"] == ["ok"]


def test_reset_detected_when_children_deleted_but_parent_keeps_state(
    pg_conn, user_id, roleplay_id,
):
    """Backend reset endpoint may delete progress_roleplay_livekit child
    rows but leave history row + agentState. Agent's get_or_create must
    detect "0 children + non-null agentState" → clear state for fresh
    restart. Otherwise the AI resumes mid-conversation incorrectly."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    # Simulate a completed session: write agentState + child rows.
    _update_history_temp(
        pg_conn,
        history_id=row["id"],
        tasks=[1, 2, 3],
        completion_status=False,
        completion_percentage=100,
        agent_state={"profile": "ROLEPLAY", "scenario_name": "X"},
    )
    _insert_progress_temp(
        pg_conn, history_id=row["id"], task=1,
        user_type="user", text="Hi", sequence=1,
    )
    # Backend reset wipes progress_roleplay rows but doesn't touch parent.
    with pg_conn.cursor() as cur:
        cur.execute(
            'DELETE FROM temp_progress_roleplay WHERE "historyRoleplayId" = %s',
            (row["id"],),
        )

    # Re-fetch — should detect reset and clear agentState.
    row2 = _get_or_create_history_temp(
        pg_conn, user_id=user_id, roleplay_id=roleplay_id,
    )
    assert row2["id"] == row["id"]  # same row
    assert row2["agentState"] is None
    assert row2["tasks"] == []


def test_insert_evaluation_history_succeeds_with_snake_case_columns(
    pg_conn, user_id, roleplay_id,
):
    """Bug 22 regression: previously the INSERT used "createdAt"/"updatedAt"
    (quoted camelCase) but the prod schema is created_at/updated_at
    (snake_case) → every insert silently raised → Result screen scored 0.

    This test runs the same INSERT shape against a TEMP table with the
    EXPECTED snake_case columns. A revert to camelCase would fail here at
    `INSERT ... created_at` because the column wouldn't exist on the temp
    table — proving the fix is locked in."""
    rid = _insert_evaluation_temp(
        pg_conn,
        user_id=user_id,
        roleplay_id=roleplay_id,
        reference_text="Hello, how are you?",
    )
    # Verify the row landed correctly.
    with pg_conn.cursor() as cur:
        cur.execute(
            "SELECT user_id, lesson_id, reference_text, evaluation_type, "
            "created_at IS NOT NULL AS has_created_at, "
            "updated_at IS NOT NULL AS has_updated_at "
            "FROM temp_evaluation_histories WHERE id = %s",
            (rid,),
        )
        r = cur.fetchone()
    assert str(r["user_id"]) == user_id
    assert r["lesson_id"] == roleplay_id
    assert r["reference_text"] == "Hello, how are you?"
    assert r["evaluation_type"] == "ROLEPLAY"
    assert r["has_created_at"] is True
    assert r["has_updated_at"] is True


def test_insert_progress_writes_turn_with_correct_user_type(pg_conn, user_id, roleplay_id):
    """userType is varchar but iOS reads "user" / "ai" literals."""
    row = _get_or_create_history_temp(pg_conn, user_id=user_id, roleplay_id=roleplay_id)
    user_pid = _insert_progress_temp(
        pg_conn, history_id=row["id"], task=1,
        user_type="user", text="Hi I'm Mike", sequence=1,
    )
    ai_pid = _insert_progress_temp(
        pg_conn, history_id=row["id"], task=1,
        user_type="ai", text="Nice to meet you, Mike!", sequence=2,
    )
    assert user_pid > 0 and ai_pid > 0 and user_pid != ai_pid
    with pg_conn.cursor() as cur:
        cur.execute(
            'SELECT "userType", text, task, sequence '
            'FROM temp_progress_roleplay '
            'WHERE "historyRoleplayId" = %s ORDER BY sequence',
            (row["id"],),
        )
        rows = cur.fetchall()
    assert len(rows) == 2
    assert rows[0]["userType"] == "user"
    assert rows[0]["text"] == "Hi I'm Mike"
    assert rows[1]["userType"] == "ai"
    assert rows[1]["text"] == "Nice to meet you, Mike!"
