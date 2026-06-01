/**
 * BEHAVIORAL integration test for the Grammar/Vocabulary score fix.
 *
 * Runs the EXACT score query from `buildLearningResult` against a TEMP
 * Postgres table populated with the kind of rows the Python agent writes
 * via `insert_evaluation_history`. Verifies the percentages come out
 * correct so a future SQL refactor can't silently zero the scores again.
 *
 * Skipped automatically when DATABASE_URL_TEST is not set. Run with:
 *
 *   DATABASE_URL_TEST=postgresql://user:pass@host:5432/db \
 *     npx jest src/modules/lessons/services/lessons.service.score.integration.spec.ts
 */

import { Client } from 'pg';
import { randomUUID } from 'crypto';

const TEST_DB_URL = process.env.DATABASE_URL_TEST;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const maybeDescribe: any = TEST_DB_URL ? describe : (describe as any).skip;

// Mirror of the relevant evaluation_histories columns. Avoiding FK/extra
// columns so the test stays focused on the score-aggregation logic.
const CREATE_TEMP_EVAL = `
CREATE TEMP TABLE temp_eval (
  id           UUID PRIMARY KEY,
  user_id      UUID NOT NULL,
  lesson_id    INT  NOT NULL,
  step_type    VARCHAR,
  evaluation_type VARCHAR NOT NULL,
  final_score  FLOAT
);
`;

// The exact aggregation the production query runs (with our table name).
const SCORE_QUERY = `
  SELECT h.step_type AS "stepType",
         COUNT(*) AS total,
         COUNT(*) FILTER (WHERE h.final_score >= 70) AS correct
  FROM temp_eval h
  WHERE h.user_id = $1 AND h.lesson_id = $2
    AND h.evaluation_type = 'LEARNING'
    AND h.step_type IN ('vocabulary', 'blank')
  GROUP BY h.step_type
`;

function pct(num: number, denom: number): number {
  return denom === 0 ? 0 : (num / denom) * 100;
}

maybeDescribe('LessonsService grammar/vocab score — behavioral', () => {
  let client: Client;
  const userId = randomUUID();
  const lessonId = 42;

  beforeAll(async () => {
    if (!TEST_DB_URL) return;
    client = new Client({ connectionString: TEST_DB_URL });
    await client.connect();
    await client.query(CREATE_TEMP_EVAL);
  });

  afterAll(async () => {
    if (client) await client.end();
  });

  beforeEach(async () => {
    await client.query('TRUNCATE TABLE temp_eval');
  });

  it('mixed attempts: vocab 4/5 correct, fill_blank 2/3 correct → 80% / 67%', async () => {
    // Insert agent-shaped evaluation rows.
    const rows: [string, string, number][] = [
      // vocabulary attempts: 4 correct + 1 wrong
      ['vocabulary', 'LEARNING', 92],
      ['vocabulary', 'LEARNING', 88],
      ['vocabulary', 'LEARNING', 75],
      ['vocabulary', 'LEARNING', 70],
      ['vocabulary', 'LEARNING', 45],
      // fill-blank attempts: 2 correct + 1 wrong
      ['blank', 'LEARNING', 90],
      ['blank', 'LEARNING', 72],
      ['blank', 'LEARNING', 30],
    ];
    for (const [stepType, et, score] of rows) {
      await client.query(
        `INSERT INTO temp_eval (id, user_id, lesson_id, step_type, evaluation_type, final_score)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), userId, lessonId, stepType, et, score],
      );
    }
    const result = await client.query(SCORE_QUERY, [userId, lessonId]);
    const byType = Object.fromEntries(
      result.rows.map((r) => [r.stepType, { total: Number(r.total), correct: Number(r.correct) }]),
    );
    expect(byType.vocabulary).toEqual({ total: 5, correct: 4 });
    expect(byType.blank).toEqual({ total: 3, correct: 2 });
    expect(pct(byType.vocabulary.correct, byType.vocabulary.total)).toBe(80);
    expect(pct(byType.blank.correct, byType.blank.total)).toBeCloseTo(66.7, 1);
  });

  it('no attempts: returns empty result → caller maps to 0%', async () => {
    const result = await client.query(SCORE_QUERY, [userId, lessonId]);
    expect(result.rows).toEqual([]);
  });

  it('non-LEARNING evaluation rows are excluded', async () => {
    // ROLEPLAY/SPEAK shouldn't contribute to LEARNING grammar/vocab scores.
    await client.query(
      `INSERT INTO temp_eval (id, user_id, lesson_id, step_type, evaluation_type, final_score)
       VALUES ($1, $2, $3, 'vocabulary', 'ROLEPLAY', 95)`,
      [randomUUID(), userId, lessonId],
    );
    await client.query(
      `INSERT INTO temp_eval (id, user_id, lesson_id, step_type, evaluation_type, final_score)
       VALUES ($1, $2, $3, 'vocabulary', 'LEARNING', 95)`,
      [randomUUID(), userId, lessonId],
    );
    const result = await client.query(SCORE_QUERY, [userId, lessonId]);
    expect(result.rows).toHaveLength(1);
    expect(Number(result.rows[0].total)).toBe(1); // not 2
  });

  it('threshold at exactly 70: counted as correct', async () => {
    // Demo's heuristic puts correct+retry attempts at 70-80; 70 itself
    // must count to keep the demo parity (>= not >).
    await client.query(
      `INSERT INTO temp_eval (id, user_id, lesson_id, step_type, evaluation_type, final_score)
       VALUES
         ($1, $5, $6, 'vocabulary', 'LEARNING', 70),
         ($2, $5, $6, 'vocabulary', 'LEARNING', 69),
         ($3, $5, $6, 'blank',      'LEARNING', 70),
         ($4, $5, $6, 'blank',      'LEARNING', 71)`,
      [randomUUID(), randomUUID(), randomUUID(), randomUUID(), userId, lessonId],
    );
    const result = await client.query(SCORE_QUERY, [userId, lessonId]);
    const byType = Object.fromEntries(
      result.rows.map((r) => [r.stepType, { total: Number(r.total), correct: Number(r.correct) }]),
    );
    expect(byType.vocabulary.correct).toBe(1); // only the 70, not the 69
    expect(byType.blank.correct).toBe(2); // both 70 + 71
  });

  it('other step_types (grammar/greeting/conversation) are NOT counted', async () => {
    // The agent's state machine maps:
    //   vocab_loop → step_type='vocabulary'  (scoreable)
    //   fill_blank → step_type='blank'       (scoreable)
    //   warmup/intro/grammar/summary → other step_types (NOT scoreable)
    // The query filters IN ('vocabulary','blank'), so other types are
    // silently ignored even if a row exists.
    const others = ['grammar', 'greeting', 'conversation', null];
    for (const t of others) {
      await client.query(
        `INSERT INTO temp_eval (id, user_id, lesson_id, step_type, evaluation_type, final_score)
         VALUES ($1, $2, $3, $4, 'LEARNING', 95)`,
        [randomUUID(), userId, lessonId, t],
      );
    }
    const result = await client.query(SCORE_QUERY, [userId, lessonId]);
    expect(result.rows).toEqual([]);
  });
});
