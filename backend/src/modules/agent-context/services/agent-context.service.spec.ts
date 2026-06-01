/**
 * Regression tests for `getFreetalkContext`.
 *
 * The Python `agent-freetalk` worker depends on this method to build
 * its system prompt and pick the welcome-back greeting. The contract
 * iOS-side is unchanged (this endpoint is internal-only), but the
 * Python side reads many keys — losing any of them silently degrades
 * the conversation memory ("forgot your name", "no time-gap context",
 * "default Daisy persona instead of user's tutor").
 *
 * Source-pattern tests (no DI bootstrap) — same approach as
 * `lessons.service.spec.ts`.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('AgentContextService.getFreetalkContext — contract for Python worker', () => {
  const SERVICE_PATH = path.join(__dirname, 'agent-context.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  function getMethodSource(name: string): string {
    const startIdx = source.indexOf(`async ${name}(`);
    expect(startIdx).toBeGreaterThan(0);
    const tail = source.slice(startIdx);
    const endMatch = tail.match(/\n {2}}\n/);
    expect(endMatch).not.toBeNull();
    const raw = tail.slice(0, endMatch!.index! + 4);
    // Strip comments so prose like "// forgot to set" doesn't match
    // assertions about actual code.
    return raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('returns a `conversation` block with type + summary + timeAwayMs + isFirstSession', () => {
    const m = getMethodSource('getFreetalkContext');
    expect(m).toMatch(/conversation:\s*\{[\s\S]*?id:\s*conversation\.id/);
    expect(m).toContain('type:');
    expect(m).toContain('lastSummary');
    expect(m).toContain('timeAwayMs');
    expect(m).toContain('isFirstSession');
  });

  it('userId scoping is enforced when caller passes one', () => {
    /*
     * Worker passes the userId from job metadata. The scoping check
     * guards against cross-account leak when the same conversationId
     * happens to exist for a different user (test data, race
     * conditions). Lock the strict { id, userId } where-clause.
     */
    const m = getMethodSource('getFreetalkContext');
    expect(m).toMatch(/userId\s*\?\s*\{\s*id:\s*conversationId,\s*userId\s*\}\s*:\s*\{\s*id:\s*conversationId\s*\}/);
  });

  it('time-away pulls from exitedAt first, then lastMessageAt, then startedAt', () => {
    /*
     * Priority matters: `exitedAt` is the most accurate "user left" signal
     * (set explicitly via PATCH /exit-time when iOS detects leaving).
     * Falling back the other way around would treat a still-active
     * session as "away forever" and trigger a wrong welcome-back.
     */
    const m = getMethodSource('getFreetalkContext');
    expect(m).toMatch(
      /conversation\.exitedAt\s*\?\?\s*conversation\.lastMessageAt\s*\?\?\s*conversation\.startedAt/,
    );
  });

  it('tutor block surfaces ALL character fields the prompt template needs', () => {
    /*
     * Adding a tutor later means changing the prompt template, not
     * the response shape. So ALL Character fields ride here. If a
     * field disappears from this response, scale-to-20-tutors breaks
     * silently (prompt has empty slot).
     */
    const m = getMethodSource('getFreetalkContext');
    for (const field of [
      'name: character.name',
      'personality:',
      'speed:',
      'countryCode:',
      'gender:',
      'introMessage:',
      'voiceIntro:',
      'responseLanguage:',
      'responseMode:',
      'responseLength:',
      'feedbackStyle:',
    ]) {
      expect(m).toContain(field);
    }
  });

  it('selectedCharacterId resolution is wired (no hardcoded tutor)', () => {
    const m = getMethodSource('getFreetalkContext');
    expect(m).toContain('user.selectedCharacterId');
    expect(m).toContain('this.characterRepo.findOne');
  });

  it('recentMessages are sorted ascending so the LLM reads them in chrono order', () => {
    /*
     * Repo query is `ORDER BY sequence DESC LIMIT N` to pick the
     * latest, but the response must hand them back ASC so the agent
     * stuffs them into the chat context in conversation order.
     */
    const m = getMethodSource('getFreetalkContext');
    expect(m).toMatch(/orderBy\(['"]p\.sequence['"]\s*,\s*['"]DESC['"]\)/);
    expect(m).toMatch(/\.sort\(\(a,\s*b\)\s*=>\s*\(a\.sequence\s*\?\?\s*0\)\s*-\s*\(b\.sequence\s*\?\?\s*0\)\)/);
  });

  it('falls back gracefully when summarizeLatest throws (cold start / OpenAI down)', () => {
    /*
     * If OpenAI summary call fails on the cold start of a conversation,
     * we MUST still return the rest of the context so the worker can
     * boot — otherwise users get a "connection failed" instead of a
     * normal "Hi, I'm Nova" intro. Lock the try/catch around
     * summarizeLatest.
     */
    const m = getMethodSource('getFreetalkContext');
    expect(m).toContain('try {');
    expect(m).toContain('this.freetalkService.summarizeLatest');
    expect(m).toMatch(/catch\s*\{[\s\S]*?lastSummary\s*=\s*['"]['"]/);
  });

  it('learner name resolves Profile.name first then User.name', () => {
    /*
     * Onboarding step 1.6 ("How should our tutor call you?") writes
     * to Profile.name. Earlier the source was User.name. Order MUST
     * be Profile-first so users who re-onboarded see the corrected
     * name in the tutor's first sentence.
     */
    const m = getMethodSource('getFreetalkContext');
    expect(m).toMatch(/profile\?\.name\?\.trim\(\)\s*\|\|\s*user\?\.name\?\.trim\(\)/);
  });

  it('CEFR pulls Profile.currentLevel first then Profile.level (placement updates win)', () => {
    /*
     * `currentLevel` is set by the placement test after onboarding
     * survey (3.4-3.5). `level` is the static value from the survey.
     * For Freetalk we want the FRESHER one — `currentLevel` first.
     */
    const m = getMethodSource('getFreetalkContext');
    expect(m).toMatch(/profile\?\.currentLevel\s*\?\?\s*profile\?\.level/);
  });

  it('controller is wired with userId-scoped freetalk route', () => {
    /*
     * The endpoint MUST be reachable via the internal route the
     * worker calls. Catches refactors that rename the path or move
     * the auth guard.
     */
    const CONTROLLER_PATH = path.join(
      __dirname,
      '..',
      'controllers',
      'agent-context.controller.ts',
    );
    const ctrl = fs.readFileSync(CONTROLLER_PATH, 'utf8');
    expect(ctrl).toContain("@Get('freetalk/:conversationId')");
    expect(ctrl).toContain('getFreetalkContext');
    expect(ctrl).toContain('@UseGuards(InternalAgentGuard)');
  });
});
