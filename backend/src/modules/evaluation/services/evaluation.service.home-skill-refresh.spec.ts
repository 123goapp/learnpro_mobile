/**
 * Regression locks for the 2026-06-03 "Home skill scores đều 0" bug.
 *
 * Two distinct breakages, fixed together:
 *
 *  (A) The LiveKit roleplay/learnpath agents write `evaluation_histories`
 *      via DIRECT SQL (agent-{roleplay,learnpath}/progress_persist.py
 *      `insert_evaluation_history`) — they bypass the REST
 *      `POST /evaluation/{roleplay,learning}` path that calls
 *      `afterEvaluationHistorySaved` → `updateOverallUserSummary`. So
 *      `user_evaluation_summaries.dimensions` (the source the Home screen
 *      reads via `getEvaluationSnapshot`) stayed frozen at the last
 *      REST-driven snapshot — typically all zero for users who only used
 *      the LiveKit-driven flows.
 *
 *      Fix: new internal endpoint
 *      `POST /internal/evaluation/refresh-user-summary` (X-Internal-Key
 *      auth via `InternalAgentGuard`) → wraps
 *      `EvaluationService.refreshUserSummary(userId)` →
 *      `updateOverallUserSummary`. Agents call it best-effort after each
 *      `insert_evaluation_history` (locked by the Python tests).
 *
 *  (B) Even when the summary was recomputed, `grammar / vocabulary /
 *      communication` came from `evaluation_histories.gpt_eval.*` — a
 *      block the LiveKit agent NEVER writes (its per-utterance rows carry
 *      Azure pronunciation only; the holistic scores go into
 *      `history_roleplay_livekit.summaryFeedback`). So the legacy path
 *      always yielded 0 even with fresh sessions. Same class as the
 *      RolePlay-Result-screen grammar=0 bug fixed earlier.
 *
 *      Fix: prefer `summaryFeedback.{grammar_score, vocab_score, comm_score}`
 *      (via the same `getFeedbackScore` clamp-or-null helper as
 *      `LessonsService.getRoleplayResult`), fall back to the legacy
 *      gpt_eval path for sessions persisted by the REST path. Applied to
 *      BOTH `updateLessonSummary` and `updateOverallUserSummary` since
 *      either can be triggered post-fix.
 *
 * Lock pattern: scan the service source for the new branch — fail loudly
 * if a future refactor drops the prefer-summaryFeedback path, the refresh
 * helper, or the internal controller wiring.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('EvaluationService — home-skill refresh (2026-06-03 regression)', () => {
  const SERVICE_PATH = path.join(__dirname, 'evaluation.service.ts');
  const CONTROLLER_PATH = path.join(
    __dirname,
    '..',
    'controllers',
    'internal-evaluation.controller.ts',
  );
  const MODULE_PATH = path.join(__dirname, '..', 'evaluation.module.ts');
  let serviceSource = '';
  let controllerSource = '';
  let moduleSource = '';

  beforeAll(() => {
    serviceSource = fs.readFileSync(SERVICE_PATH, 'utf8');
    controllerSource = fs.readFileSync(CONTROLLER_PATH, 'utf8');
    moduleSource = fs.readFileSync(MODULE_PATH, 'utf8');
  });

  function sliceFn(header: string): string {
    const startIdx = serviceSource.indexOf(header);
    expect(startIdx).toBeGreaterThan(0);
    const region = serviceSource.slice(startIdx, startIdx + 6000);
    return region
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  // ── Bug (B): prefer summaryFeedback in BOTH summary updaters ───────────

  it('updateOverallUserSummary fetches HistoryRoleplayLivekit + prefers summaryFeedback', () => {
    const region = sliceFn('private async updateOverallUserSummary(');
    expect(region).toContain('this.dataSource');
    expect(region).toContain('getRepository(HistoryRoleplayLivekit)');
    expect(region).toMatch(/where:\s*{\s*userId\s*}/);
    expect(region).toMatch(/order:\s*{\s*updatedAt:\s*'DESC'\s*}/);
    expect(region).toContain("getFeedbackScore(rpFeedbackUser, 'grammar_score')");
    expect(region).toContain("getFeedbackScore(rpFeedbackUser, 'vocab_score')");
    expect(region).toContain("getFeedbackScore(rpFeedbackUser, 'comm_score')");
    // ?? fallback to gpt_eval kept for legacy REST-saved rows.
    expect(region).toMatch(/summaryGrammarUser\s*\?\?\s*gptGrammarFromEvalUser/);
    expect(region).toMatch(/summaryCommUser\s*\?\?\s*gptCommFromEvalUser/);
    // Vocab prefers LP_Tab1 when positive (more granular), falls back to summary.
    expect(region).toMatch(
      /vocabFromTab1User\s*>\s*0\s*\?\s*vocabFromTab1User\s*:\s*\(summaryVocabUser\s*\?\?\s*0\)/,
    );
  });

  it('updateLessonSummary scopes summaryFeedback to this lesson (roleplayId=lessonId)', () => {
    const region = sliceFn('private async updateLessonSummary(');
    expect(region).toContain('getRepository(HistoryRoleplayLivekit)');
    expect(region).toMatch(/where:\s*{\s*userId,\s*roleplayId:\s*lessonId\s*}/);
    expect(region).toContain("getFeedbackScore(rpFeedbackLesson, 'grammar_score')");
    expect(region).toContain("getFeedbackScore(rpFeedbackLesson, 'vocab_score')");
    expect(region).toContain("getFeedbackScore(rpFeedbackLesson, 'comm_score')");
    expect(region).toMatch(/summaryGrammarLesson\s*\?\?\s*gptGrammarFromEval/);
    expect(region).toMatch(/summaryCommLesson\s*\?\?\s*gptCommFromEval/);
    expect(region).toMatch(
      /vocabFromTab1\s*>\s*0\s*\?\s*vocabFromTab1\s*:\s*\(summaryVocabLesson\s*\?\?\s*0\)/,
    );
  });

  it('getFeedbackScore helper returns clamped number or null (never 0-by-default)', () => {
    const region = sliceFn('private getFeedbackScore(');
    // Missing → null (so caller can fall back), NOT 0.
    expect(region).toMatch(/if \(!feedback\) return null/);
    expect(region).toMatch(/typeof raw !== 'number'[\s\S]*return null/);
    // Valid → clamp into 0-100.
    expect(region).toContain('Math.max(0, Math.min(100, Math.round(raw)))');
  });

  // ── Bug (A): refresh endpoint + service wrapper ────────────────────────

  it('exposes a public refreshUserSummary that delegates to updateOverallUserSummary', () => {
    const region = sliceFn('async refreshUserSummary(');
    expect(region).toContain('updateOverallUserSummary(userId)');
  });

  it('mounts InternalEvaluationController behind InternalAgentGuard at /internal/evaluation', () => {
    expect(controllerSource).toContain("@Controller('internal/evaluation')");
    expect(controllerSource).toContain('@UseGuards(InternalAgentGuard)');
    expect(controllerSource).toMatch(/@Post\('refresh-user-summary'\)/);
    expect(controllerSource).toContain(
      'this.evaluationService.refreshUserSummary(body.userId)',
    );
  });

  it('registers the internal controller in EvaluationModule', () => {
    expect(moduleSource).toContain('InternalEvaluationController');
    expect(moduleSource).toMatch(
      /controllers:\s*\[[\s\S]*InternalEvaluationController[\s\S]*\]/,
    );
  });
});
