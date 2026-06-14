/**
 * Regression tests for the per-lesson summary recompute on RolePlay completion
 * (2026-06-12 — Home "Giao tiếp" = 0).
 *
 * Bug: the LiveKit RolePlay agent writes history_roleplay_livekit.summaryFeedback
 * (comm/grammar/vocab) DIRECTLY, bypassing the backend. `updateLessonSummary` —
 * the only writer of a ROLEPLAY row into lesson_evaluation_summaries — is only
 * called from afterEvaluationHistorySaved (REST path), which never fires for
 * agent sessions. So lesson_evaluation_summaries has NO roleplay row and
 * getLevelScopedSnapshot averages communication over learning/speak rows only
 * → Home communication = 0 for every user who role-played through the agent.
 *
 * Fix (event-driven to avoid a circular dep EvaluationModule ↔ RolePlayLivekitModule,
 * mirroring user.summary.recompute):
 *   - EvaluationService exposes refreshLessonSummary(userId, lessonId) +
 *     an @OnEvent('lesson.summary.recompute') listener that recomputes then
 *     invalidates user aggregates (so Home reads fresh AFTER the row is written).
 *   - RoleplayLivekitService.resultLesson (FE hits it when the result screen
 *     shows, AFTER summaryFeedback is persisted) emits the event with the
 *     roleplayId as lessonId.
 *
 * Lock pattern: scan both source files; fail loudly if a refactor drops the
 * trigger or the listener (which would bring the 0-communication bug back).
 */

import * as fs from 'fs';
import * as path from 'path';

describe('EvaluationService + RoleplayLivekitService — lesson.summary.recompute wiring (regression)', () => {
  const EVAL_PATH = path.join(__dirname, 'evaluation.service.ts');
  const RP_PATH = path.join(
    __dirname,
    '..',
    '..',
    'role-play-livekit',
    'services',
    'role-play-livekit.service.ts',
  );
  let evalSrc = '';
  let rpSrc = '';

  beforeAll(() => {
    evalSrc = fs.readFileSync(EVAL_PATH, 'utf8');
    rpSrc = fs.readFileSync(RP_PATH, 'utf8');
  });

  it('EvaluationService exposes a public refreshLessonSummary wrapper around updateLessonSummary', () => {
    expect(evalSrc).toMatch(/async refreshLessonSummary\(userId: string, lessonId: number\)/);
    expect(evalSrc).toMatch(/refreshLessonSummary[\s\S]*?this\.updateLessonSummary\(userId, lessonId\)/);
  });

  it('EvaluationService listens for lesson.summary.recompute and invalidates aggregates after recompute', () => {
    expect(evalSrc).toContain("@OnEvent('lesson.summary.recompute'");
    expect(evalSrc).toMatch(/async handleLessonSummaryRecompute\(/);
    const start = evalSrc.indexOf('async handleLessonSummaryRecompute(');
    const region = evalSrc.slice(start, start + 900);
    expect(region).toContain('this.refreshLessonSummary(userId, lessonId)');
    // invalidate must come AFTER the refresh call (fresh Home read, no race)
    const refreshIdx = region.indexOf('this.refreshLessonSummary(');
    const invalidateIdx = region.indexOf('invalidateUserAggregates(userId)');
    expect(refreshIdx).toBeGreaterThan(0);
    expect(invalidateIdx).toBeGreaterThan(refreshIdx);
  });

  it('LearnPath result paths recompute DIRECTLY (roleplay Tab 3 — Bug 2026-06-13/14)', () => {
    // The bottombar resultLesson emits the event (it can't inject EvaluationService —
    // circular dep). But a LearnPath lesson's RolePlay (Tab 3) finishes through
    // lessons.service result endpoints, where the event NEVER reached the handler
    // (2026-06-14). So those paths call refreshLessonSummary DIRECTLY
    // (evaluationService IS injected in lessons.service) — must stay, or Home
    // communication stays 0 for that lesson.
    const lessonsSrc = fs.readFileSync(
      path.join(__dirname, '..', '..', 'lessons', 'services', 'lessons.service.ts'),
      'utf8',
    );
    // getRoleplayResult: lessonBundleId IS the roleplayId here
    const rp = lessonsSrc.slice(
      lessonsSrc.indexOf('async getRoleplayResult('),
      lessonsSrc.indexOf('async getRoleplayResult(') + 900,
    );
    expect(rp).toContain('refreshLessonSummary(userId, lessonBundleId)');
    // getOverallResult: uses bundle.roleplayId
    const ov = lessonsSrc.slice(
      lessonsSrc.indexOf('async getOverallResult('),
      lessonsSrc.indexOf('async getOverallResult(') + 1600,
    );
    expect(ov).toContain('refreshLessonSummary(userId, bundle.roleplayId)');
  });

  it('RoleplayLivekitService injects EventEmitter2 and emits the event from resultLesson', () => {
    expect(rpSrc).toContain("import { EventEmitter2 } from '@nestjs/event-emitter'");
    expect(rpSrc).toMatch(/private readonly eventEmitter: EventEmitter2/);
    const start = rpSrc.indexOf('async resultLesson(');
    expect(start).toBeGreaterThan(0);
    const region = rpSrc.slice(start, start + 1200);
    expect(region).toMatch(
      /this\.eventEmitter\.emit\(\s*'lesson\.summary\.recompute',\s*{\s*userId,\s*lessonId:\s*roleplayId\s*}\s*\)/,
    );
  });
});
