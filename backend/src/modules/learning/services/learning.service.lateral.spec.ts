/**
 * BEHAVIORAL integration test for the LATERAL ordering fix.
 *
 * Second line of defense after `learning.service.spec.ts` (static-source
 * scanning). This test actually executes SQL: builds a TEMP TABLE that
 * mirrors `user_progress_history` (no FKs, no schema mutation on the
 * real DB), inserts two rows simulating the
 *   "user completed → restarted fresh session"
 * scenario, then runs both the OLD and NEW ORDER BY against the same
 * data so the assertions document the regression contract:
 *
 *   - NEW (`completionPercentage DESC, updatedAt DESC`) → picks 90
 *   - OLD (`updatedAt DESC`)                            → picks 0
 *
 * Reads env `DATABASE_URL_TEST` (any writable Postgres ≥ 12). The whole
 * test runs in one TEMP-table-scoped Postgres session — nothing is
 * committed against any application schema. To run:
 *
 *   DATABASE_URL_TEST=postgresql://user:pass@host:5432/db \
 *     npx jest src/modules/learning/services/learning.service.lateral.spec.ts
 *
 * Skipped automatically when DATABASE_URL_TEST is unset (CI lane that
 * doesn't provision Postgres, pre-commit hooks, etc.).
 */

import { Client } from 'pg';
import { randomUUID } from 'crypto';

const TEST_DB_URL = process.env.DATABASE_URL_TEST;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const maybeDescribe: any = TEST_DB_URL ? describe : (describe as any).skip;

const CREATE_TEMP_TABLE = `
  CREATE TEMP TABLE temp_uph (
    id          SERIAL PRIMARY KEY,
    "userId"    UUID NOT NULL,
    "lessonId"  INT NOT NULL,
    "completionPercentage" INT,
    "completionStatus"     BOOLEAN,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
  ) ON COMMIT PRESERVE ROWS
`;

const NEW_ORDER_BY = `
  SELECT h."completionPercentage" AS pct
  FROM temp_uph h
  WHERE h."userId" = $1 AND h."lessonId" = $2
  ORDER BY h."completionPercentage" DESC NULLS LAST,
           h."updatedAt" DESC
  LIMIT 1
`;

const OLD_ORDER_BY = `
  SELECT h."completionPercentage" AS pct
  FROM temp_uph h
  WHERE h."userId" = $1 AND h."lessonId" = $2
  ORDER BY h."updatedAt" DESC
  LIMIT 1
`;

maybeDescribe('LearningService LATERAL — behavioral SQL test', () => {
  let client: Client;
  const userId = randomUUID();
  const lessonId = 1;

  beforeAll(async () => {
    if (!TEST_DB_URL) return;
    client = new Client({ connectionString: TEST_DB_URL });
    await client.connect();
    await client.query(CREATE_TEMP_TABLE);
  });

  afterAll(async () => {
    // TEMP table is auto-dropped when the session ends. Just close.
    if (client) await client.end();
  });

  // Clean rows between tests (TEMP table persists for the session).
  beforeEach(async () => {
    await client.query('TRUNCATE TABLE temp_uph');
  });

  it('NEW ORDER BY picks higher-percentage row when 2 duplicates exist', async () => {
    // Older completed row (90%) + newer fresh row (0%) → simulate the bug
    // scenario.
    await client.query(
      `
      INSERT INTO temp_uph
        ("userId", "lessonId", "completionPercentage", "completionStatus",
         "createdAt", "updatedAt")
      VALUES
        ($1, $2, 90, true,  NOW() - INTERVAL '1 hour', NOW() - INTERVAL '1 hour'),
        ($1, $2, 0,  false, NOW() - INTERVAL '1 minute', NOW())
      `,
      [userId, lessonId],
    );

    const r = await client.query(NEW_ORDER_BY, [userId, lessonId]);
    expect(r.rows).toHaveLength(1);
    expect(Number(r.rows[0].pct)).toBe(90);
  });

  it('OLD ORDER BY (regressed) would pick 0%-row → proves the fix matters', async () => {
    await client.query(
      `
      INSERT INTO temp_uph
        ("userId", "lessonId", "completionPercentage", "completionStatus",
         "createdAt", "updatedAt")
      VALUES
        ($1, $2, 90, true,  NOW() - INTERVAL '1 hour', NOW() - INTERVAL '1 hour'),
        ($1, $2, 0,  false, NOW() - INTERVAL '1 minute', NOW())
      `,
      [userId, lessonId],
    );

    const r = await client.query(OLD_ORDER_BY, [userId, lessonId]);
    expect(Number(r.rows[0].pct)).toBe(0); // ← the bug, if anyone reverts
  });

  it('single-row case: NEW and OLD orderings return the same row (no behavior change)', async () => {
    await client.query(
      `
      INSERT INTO temp_uph
        ("userId", "lessonId", "completionPercentage", "completionStatus",
         "createdAt", "updatedAt")
      VALUES ($1, $2, 42, false, NOW() - INTERVAL '5 minutes', NOW())
      `,
      [userId, lessonId],
    );

    const newPick = await client.query(NEW_ORDER_BY, [userId, lessonId]);
    const oldPick = await client.query(OLD_ORDER_BY, [userId, lessonId]);
    expect(Number(newPick.rows[0].pct)).toBe(42);
    expect(Number(oldPick.rows[0].pct)).toBe(42);
  });

  it('three duplicates of different progress: highest still wins', async () => {
    // Adds robustness against future replay-after-replay scenarios.
    await client.query(
      `
      INSERT INTO temp_uph
        ("userId", "lessonId", "completionPercentage", "completionStatus",
         "createdAt", "updatedAt")
      VALUES
        ($1, $2, 30, false, NOW() - INTERVAL '3 hour', NOW() - INTERVAL '3 hour'),
        ($1, $2, 75, false, NOW() - INTERVAL '2 hour', NOW() - INTERVAL '2 hour'),
        ($1, $2, 10, false, NOW() - INTERVAL '1 minute', NOW())
      `,
      [userId, lessonId],
    );

    const r = await client.query(NEW_ORDER_BY, [userId, lessonId]);
    expect(Number(r.rows[0].pct)).toBe(75);
  });

  it('NULL completionPercentage rows: NULLS LAST drops them below numeric rows', async () => {
    // Edge case: the reset endpoint clears stepCurrent/completionPercentage
    // to NULL on the parent row. Such rows must NOT win against a real
    // numeric row, even if their updatedAt is newest.
    await client.query(
      `
      INSERT INTO temp_uph
        ("userId", "lessonId", "completionPercentage", "completionStatus",
         "createdAt", "updatedAt")
      VALUES
        ($1, $2, 50,   false, NOW() - INTERVAL '1 hour', NOW() - INTERVAL '1 hour'),
        ($1, $2, NULL, NULL,  NOW() - INTERVAL '1 minute', NOW())
      `,
      [userId, lessonId],
    );

    const r = await client.query(NEW_ORDER_BY, [userId, lessonId]);
    expect(Number(r.rows[0].pct)).toBe(50);
  });
});
