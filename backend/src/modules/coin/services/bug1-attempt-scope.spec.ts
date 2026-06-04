import * as fs from 'fs';
import * as path from 'path';

/**
 * Bug 1 — "Reset học lại vẫn tính có thưởng coin" (attempt-scoped completion coins).
 *
 * Every learning-completion coin reward (LEARN +5, ROLEPLAY +10/+30, SPEAK +5,
 * COMPLETE_ALL_TABS +20) is idempotent by an idempotency key. Before this fix the
 * key was scoped only to the user+lesson, so once granted it could NEVER be earned
 * again — even after the user reset the tab and re-completed it. The product rule
 * is the opposite: a reset + re-completion must re-grant the reward.
 *
 * The durable fix is to embed a per-completion `attempt` counter in every key. The
 * counter lives on the row that SURVIVES a reset for each tab:
 *   - LEARN     → lesson_history_summary.learnAttempt          (user_progress_history is DELETEd on reset)
 *   - ROLEPLAY  → history_roleplay_livekit.attempt             (row is UPDATEd, not deleted)
 *   - SPEAK     → progress_speak.attempt                       (row is UPDATEd, not deleted)
 *   - ALL_TABS  → lesson_history_summary.attempt               (bundle row is kept)
 * and each reset path bumps that counter so the next completion produces a fresh key.
 *
 * These source locks guard the attempt-scoped key shape + the reset-time bump at
 * EVERY grant/reset site, so a future edit that drops `:a${...}` (re-introducing the
 * once-ever bug) fails CI. Behavioral coverage of the main grant choke-points lives
 * in learning.service.coin-grant.spec.ts, lesson-history.service.coin-grant.spec.ts,
 * role-play-livekit.service.coin-grant.spec.ts and lessons.service.coin-all-tabs.spec.ts.
 */

const SRC = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

describe('Bug 1 — attempt-scoped completion coin keys (every grant site)', () => {
  it('LEARN — learning.service getLessonSummaries keys by learnAttempt', () => {
    const s = read('learning/services/learning.service.ts');
    expect(s).toContain('complete_learn:${userId}:${learningLessonId}:a${learnAttempt}');
    expect(s).toContain('complete_roleplay:${userId}:${roleplayId}:a${roleplayAttempt}');
  });

  it('LEARN — agent-instruction.service next-instruction keys by learnAttempt', () => {
    const s = read('step/services/agent-instruction.service.ts');
    expect(s).toContain('complete_learn:${userId}:${lessonId}:a${learnAttempt}');
    expect(s).toContain('getLearnAttempt');
  });

  it('LEARN + ROLEPLAY — lesson-history.service computeSummary safety-net keys by attempt', () => {
    const s = read('history/services/lesson-history.service.ts');
    expect(s).toContain('complete_learn:${userId}:${lessonId}:a${learnAttempt}');
    expect(s).toContain(
      'complete_roleplay:${userId}:${roleplayHistory.roleplayId}:a${roleplayAttempt}',
    );
  });

  it('ROLEPLAY — chat-roleplay saveTaskDoneInLesson keys by history.attempt', () => {
    const s = read('chat-roleplay-livekit/services/chat-roleplay-livekit.service.ts');
    expect(s).toContain('complete_roleplay:${userId}:${lessonId}:a${history.attempt ?? 1}');
  });

  it('ROLEPLAY — role-play-livekit Home-list hook keys by attempt', () => {
    const s = read('role-play-livekit/services/role-play-livekit.service.ts');
    expect(s).toContain('complete_roleplay:${userId}:${roleplayId}:a${attempt}');
  });

  it('SPEAK — speaks.service confirmNextWord keys by saved.attempt', () => {
    const s = read('speaks/services/speaks.service.ts');
    expect(s).toContain('complete_speak:${userId}:${lessonId}:a${saved.attempt ?? 1}');
  });
});

describe('Bug 1 — each reset path bumps the surviving attempt counter', () => {
  it('ROLEPLAY reset bumps history_roleplay_livekit.attempt', () => {
    const s = read('chat-roleplay-livekit/services/chat-roleplay-livekit.service.ts');
    expect(s).toMatch(/increment\(\s*\{\s*id:\s*In\(historyIds\)\s*\},\s*'attempt',\s*1\s*\)/);
  });

  it('SPEAK reset bumps progress_speak.attempt', () => {
    const s = read('speaks/services/histories-speak.service.ts');
    expect(s).toMatch(/increment\(\s*\{\s*userId,\s*lessonId\s*\},\s*'attempt',\s*1\s*\)/);
  });

  it('LEARN reset bumps lesson_history_summary.learnAttempt (full reset + per-lesson)', () => {
    const s = read('history/services/progress-lesson.service.ts');
    // Full (all-lessons) reset: counter +1 across the user's summary rows.
    expect(s).toContain('SET "learnAttempt" = "learnAttempt" + 1 WHERE "userId" = $1');
    // Per-lesson reset: upsert so the counter is bumped (or seeded to 2) for that lesson.
    expect(s).toContain('DO UPDATE SET "learnAttempt" = "lesson_history_summary"."learnAttempt" + 1');
  });
});
