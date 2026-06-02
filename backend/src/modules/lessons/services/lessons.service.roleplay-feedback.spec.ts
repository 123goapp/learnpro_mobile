/**
 * Regression tests for `getRoleplayResult` feedback source.
 *
 * Change (2026-06-02): the RolePlay Result screen's detailed feedback now
 * comes from the agent's persisted `summaryFeedback` (highlights / suggestions
 * generated live during end_roleplay), served as `comment` WITHOUT a second
 * OpenAI call. The old `buildRoleplaySummaryPrompt` + `openaiService.callPrompt`
 * path remains ONLY as a fallback for legacy sessions whose feedback column is
 * empty.
 *
 * Change (2026-06-03): the Result-screen GRAMMAR score now comes from the
 * persisted summaryFeedback.grammar_score (the agent never writes a gpt_eval
 * block, so the old evaluation_histories path always yielded 0). Fluency /
 * pronunciation / prosody / communication still come from evaluation_histories.
 *
 * What must NOT regress:
 *   - Grammar prefers summaryFeedback.grammar_score, falling back to the
 *     gpt_eval average for legacy sessions (getFeedbackScore returns null, not 0).
 *   - Fluency/pronunciation/prosody/communication still from evaluation_histories.
 *   - When persisted feedback exists, NO LLM call is made (return early).
 *   - When it is missing, the OpenAI fallback still runs so old data still
 *     gets a comment.
 *   - composeRoleplayComment joins highlights + suggestions and returns '' on
 *     empty so the fallback can trigger.
 *
 * Lock pattern: scan the source for the new branch; fail loudly if a future
 * refactor drops the persisted-feedback path or its fallback.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('LessonsService — getRoleplayResult feedback source (regression)', () => {
  const SERVICE_PATH = path.join(__dirname, 'lessons.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  function sliceFn(header: string): string {
    const startIdx = source.indexOf(header);
    expect(startIdx).toBeGreaterThan(0);
    const endMatch = source.slice(startIdx).match(/\n {2}}\n/);
    expect(endMatch).not.toBeNull();
    const raw = source.slice(startIdx, startIdx + (endMatch!.index ?? 4000));
    return raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('reads persisted summaryFeedback from the latest roleplay history row', () => {
    const region = sliceFn('async getRoleplayResult(');
    expect(region).toContain('this.roleplayHistoryRepo.findOne');
    expect(region).toMatch(/where:\s*{\s*userId,\s*roleplayId:\s*bundle\.id\s*}/);
    expect(region).toMatch(/order:\s*{\s*updatedAt:\s*'DESC'\s*}/);
    expect(region).toContain('summaryFeedback');
  });

  it('serves persisted feedback as comment WITHOUT calling OpenAI (early return)', () => {
    const region = sliceFn('async getRoleplayResult(');
    expect(region).toContain('composeRoleplayComment');
    // The persisted branch must return BEFORE the buildRoleplaySummaryPrompt /
    // callPrompt block — i.e. no LLM call when feedback exists.
    const persistIdx = region.indexOf('if (persistedComment)');
    const promptIdx = region.indexOf('buildRoleplaySummaryPrompt');
    expect(persistIdx).toBeGreaterThan(0);
    expect(promptIdx).toBeGreaterThan(persistIdx);
    // The early return ships the persisted comment.
    expect(region).toMatch(/if \(persistedComment\)[\s\S]*comment:\s*persistedComment/);
  });

  it('keeps the OpenAI fallback for legacy sessions without persisted feedback', () => {
    const region = sliceFn('async getRoleplayResult(');
    // Fallback path still constructs the prompt and calls the model.
    expect(region).toContain('this.openaiService.callPrompt');
    expect(region).toMatch(/buildRoleplaySummaryPrompt\(/);
  });

  it('sources grammar from persisted summaryFeedback, falling back to gpt_eval (Bug 2026-06-03)', () => {
    const region = sliceFn('async getRoleplayResult(');
    // Bug 2026-06-03: the LiveKit RolePlay agent writes its holistic scores into
    // history_roleplay_livekit.summaryFeedback but NO gpt_eval block on the
    // evaluation_histories rows, so getGptNumber('grammar_score') was always 0 →
    // Result screen showed grammar=0. Grammar must now PREFER feedback's
    // grammar_score and fall back to the gpt_eval average only for legacy rows.
    expect(region).toContain("getFeedbackScore(feedback, 'grammar_score')");
    // The preference uses ?? so a null (missing) feedback score falls through.
    expect(region).toMatch(/feedbackGrammar\s*\?\?[\s\S]*getGptNumber\(h, 'grammar_score'\)/);
    // Fluency/pronunciation/prosody still come from evaluation_histories.
    expect(region).toContain('this.evalRepo.find');
    expect(region).toMatch(/skill:\s*'grammar'/);
  });

  it('getFeedbackScore returns a clamped number or null (never 0-by-default)', () => {
    const region = sliceFn('private getFeedbackScore(');
    // Missing/invalid → null (so caller can fall back), NOT 0.
    expect(region).toMatch(/if \(!feedback\) return null/);
    expect(region).toMatch(/typeof raw !== 'number'[\s\S]*return null/);
    // Valid → clamped into 0-100.
    expect(region).toContain('Math.max(0, Math.min(100, Math.round(raw)))');
  });

  it('composeRoleplayComment joins highlights + suggestions and returns "" when empty', () => {
    const region = sliceFn('private composeRoleplayComment(');
    expect(region).toContain('feedback.highlights');
    expect(region).toContain('feedback.suggestions');
    expect(region).toContain(".join(' ')");
    // Empty / null feedback → '' so the caller falls back to the LLM comment.
    expect(region).toMatch(/if \(!feedback\) return ''/);
  });
});
