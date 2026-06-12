/**
 * Regression tests for `getOverallResult` skill-score source (2026-06-12).
 *
 * Bug: the lesson-completion "Hoàn thành chủ đề" screen showed Ngữ pháp 0 /
 * Giao tiếp 0 (and vocab 0) while Trôi chảy / Phát âm had real scores. Root
 * cause = same family as the 2026-06-03 getRoleplayResult fix: the LiveKit
 * RolePlay agent persists holistic comm/grammar/vocab into
 * history_roleplay_livekit.summaryFeedback but NEVER writes a gpt_eval block on
 * the per-utterance evaluation_histories rows, so
 * getGptNumber('grammar_score'/'comm_score'/'vocab_score') averaged over
 * all-zero rows → 0. getRoleplayResult was fixed but getOverallResult was not.
 *
 * What must NOT regress:
 *   - grammar/communication/vocabulary prefer summaryFeedback (latest roleplay
 *     session for bundle.roleplayId), falling back to the gpt_eval average for
 *     legacy sessions (getFeedbackScore returns null, not 0 → ?? fallback).
 *   - fluency/pronunciation still come straight from evaluation_histories cols.
 *   - the PREVIOUS value mirrors feedback when used → delta = 0 (no misleading
 *     +score vs the all-zero gpt_eval baseline).
 *
 * Lock pattern: scan the source; fail loudly if a refactor drops the
 * feedback-preferring branch (which would bring the 0-scores bug back).
 */

import * as fs from 'fs';
import * as path from 'path';

describe('LessonsService — getOverallResult skill-score source (regression)', () => {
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
    const raw = source.slice(startIdx, startIdx + (endMatch!.index ?? 8000));
    return raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('fetches the latest roleplay summaryFeedback for the bundle', () => {
    const region = sliceFn('async getOverallResult(');
    expect(region).toContain('this.roleplayHistoryRepo.findOne');
    expect(region).toMatch(/roleplayId:\s*bundle\.roleplayId/);
    expect(region).toMatch(/order:\s*{\s*updatedAt:\s*'DESC'\s*}/);
    expect(region).toContain('getFeedbackScore');
  });

  it('prefers summaryFeedback for grammar / communication / vocabulary with gpt_eval fallback', () => {
    const region = sliceFn('async getOverallResult(');
    // current averages must use `feedbackX ?? avg(gpt_eval...)`
    expect(region).toMatch(/averageGrammar\s*=\s*[\s\S]*?feedbackGrammar\s*\?\?/);
    expect(region).toMatch(/averageCom\s*=\s*[\s\S]*?feedbackComm\s*\?\?/);
    expect(region).toMatch(/averageVocabulary\s*=\s*[\s\S]*?feedbackVocab\s*\?\?/);
    // the gpt_eval path must STILL be present as the fallback (legacy sessions)
    expect(region).toContain("this.getGptNumber(h, 'grammar_score')");
    expect(region).toContain("this.getGptNumber(h, 'comm_score')");
    expect(region).toContain("this.getGptNumber(h, 'vocab_score')");
  });

  it('keeps fluency/pronunciation sourced from evaluation_histories columns', () => {
    const region = sliceFn('async getOverallResult(');
    expect(region).toMatch(/averageFluency\s*=\s*this\.avg\(currentHistories\.map\(\(h\)\s*=>\s*h\.fluencyScore\)\)/);
    expect(region).toMatch(
      /averagePronunciation\s*=\s*this\.avg\(currentHistories\.map\(\(h\)\s*=>\s*h\.pronunciationScore\)\)/,
    );
  });

  it('mirrors feedback into the PREVIOUS value so delta is 0 (no ghost +score)', () => {
    const region = sliceFn('async getOverallResult(');
    expect(region).toMatch(/previousAverageGrammar\s*=\s*[\s\S]*?feedbackGrammar\s*\?\?/);
    expect(region).toMatch(/previousAverageCom\s*=\s*[\s\S]*?feedbackComm\s*\?\?/);
    expect(region).toMatch(/previousAverageVocabulary\s*=\s*[\s\S]*?feedbackVocab\s*\?\?/);
  });
});
