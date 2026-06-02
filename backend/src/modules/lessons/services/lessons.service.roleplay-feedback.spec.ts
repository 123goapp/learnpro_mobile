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
 * What must NOT regress:
 *   - The score path is untouched (averageSkillScores still from
 *     evaluation_histories — the Bug-2026-05-31 grammar=0 fix stays intact).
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

  it('does NOT change the score source (skill scores still from evaluation_histories)', () => {
    const region = sliceFn('async getRoleplayResult(');
    // The Bug-2026-05-31 fix: grammar from getGptNumber, others from evalRepo.
    expect(region).toContain('this.evalRepo.find');
    expect(region).toMatch(/skill:\s*'grammar'/);
    expect(region).toMatch(/getGptNumber\(h, 'grammar_score'\)/);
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
