/**
 * Regression tests for `buildLearningResult` Grammar/Vocabulary score
 * calculation.
 *
 * History:
 *   Previously the method counted "completed" turns by:
 *     - INNER JOINing user_progress_learning_lesson_history.step → steps.id
 *     - filtering h.userType='ai' AND h.isCorrect=true AND attemptNumber<=3
 *   The Python LearnPath agent does NOT populate h.step as an FK (stores a
 *   logical step counter) and never sets h.isCorrect/attemptNumber, so this
 *   join returned 0 → grammar/vocabulary scores were ALWAYS 0 on the Result
 *   screen.
 *
 * Fix:
 *   Count from `evaluation_histories` (which the agent's `record_attempt`
 *   tool populates authoritatively via insert_evaluation_history). Use
 *   `final_score >= 70` as the correct/incorrect threshold (matches the
 *   agent's heuristic — correct+first_attempt → 85-95, correct+retry →
 *   70-80, wrong → 30-50).
 *
 * Lock pattern: scan the source for the new query shape; fail loudly if a
 * future refactor reverts to the broken JOIN.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('LessonsService — Grammar/Vocab score query (regression)', () => {
  const SERVICE_PATH = path.join(__dirname, 'lessons.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  function getBuildLearningResultBody(): string {
    // Slice from the function header to its closing brace, then STRIP
    // // line-comments and /* */ block-comments so assertions checking for
    // "forbidden" identifiers don't false-positive on prose comments that
    // explain why those identifiers were removed.
    const startIdx = source.indexOf('async buildLearningResult');
    expect(startIdx).toBeGreaterThan(0);
    const endMatch = source.slice(startIdx).match(/\n {2}}\n/);
    expect(endMatch).not.toBeNull();
    const raw = source.slice(startIdx, startIdx + (endMatch!.index ?? 4000));
    // Strip /* ... */ block comments first, then // ... line comments.
    return raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('buildLearningResult queries evaluation_histories grouped by step_type', () => {
    const region = getBuildLearningResultBody();
    // The new implementation runs a query against `evalRepo` selecting
    // `h.stepType` with a `COUNT(*) FILTER (WHERE h.finalScore >= 70)`.
    expect(region).toContain('this.evalRepo');
    expect(region).toMatch(/h\.stepType.*stepType/);
    expect(region).toMatch(/COUNT\(\*\) FILTER \(WHERE h\.finalScore >= 70\)/);
    expect(region).toMatch(/h\.evaluationType[\s\S]*LEARNING/);
    // Filter step_type to vocabulary + blank (the two scoreable steps the
    // agent emits from record_attempt).
    expect(region).toContain("'vocabulary'");
    expect(region).toContain("'blank'");
  });

  it("buildLearningResult must NOT depend on the broken INNER JOIN steps", () => {
    const region = getBuildLearningResultBody();
    // The previous failing query joined Step on h.step (an integer FK that
    // the agent doesn't populate as an FK), filtered on h.isCorrect=true
    // (which the agent never sets), and filtered userType=AI. Each of
    // these is a smell that the broken query is back.
    expect(region).not.toMatch(/innerJoin\s*\(\s*Step,/);
    expect(region).not.toMatch(/h\.isCorrect/);
    expect(region).not.toMatch(/h\.attemptNumber/);
  });

  it('returns the same averageSkillScores shape iOS expects', () => {
    // iOS reads result.averageSkillScores[0..1] with skills "grammar" and
    // "vocabulary". The fix must preserve that exact response shape so
    // FE doesn't need a Codable change.
    const region = getBuildLearningResultBody();
    expect(region).toMatch(/skill:\s*['"]grammar['"]/);
    expect(region).toMatch(/skill:\s*['"]vocabulary['"]/);
    expect(region).toMatch(/percentGrammar/);
    expect(region).toMatch(/percentVocabs/);
  });
});
