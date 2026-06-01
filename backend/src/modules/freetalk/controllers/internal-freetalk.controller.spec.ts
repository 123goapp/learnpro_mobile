/**
 * Regression lock for the InternalFreetalkController routes.
 *
 * The 2026-06-01 bug: Python `agent-freetalk` worker hit 401
 * Unauthorized on every per-turn `POST /freetalk/conversations/:id/messages`
 * call because that route is `AuthGuard` (Bearer JWT) — the agent
 * holds only `X-Internal-Key`. As a result `progress_freetalk` stayed
 * empty + iOS history UI showed conversations with 0 messages.
 *
 * Fix: a parallel set of routes under `internal/freetalk/conversations/*`
 * guarded by `InternalAgentGuard`. These tests pin the routes + guard
 * + service delegation so a future "tidy up" can't accidentally drop
 * one of them.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('InternalFreetalkController — agent-only persistence routes', () => {
  const CTRL_PATH = path.join(__dirname, 'internal-freetalk.controller.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(CTRL_PATH, 'utf8');
  });

  it('@Controller path lives under internal/ (agent-only namespace)', () => {
    expect(source).toContain(
      "@Controller('internal/freetalk/conversations')",
    );
  });

  it('uses InternalAgentGuard (NOT AuthGuard)', () => {
    /*
     * Critical. Switching to AuthGuard here reintroduces the 401 bug
     * the agent originally hit on the user-facing routes. The whole
     * point of this controller is the auth surface change.
     */
    expect(source).toContain('@UseGuards(InternalAgentGuard)');
    // Negative — bare AuthGuard import is a smell. Catch a copy-paste.
    expect(source).not.toMatch(/from\s+['"][^'"]*auth\.guard/);
  });

  it('exposes POST :id/messages, POST :id/summary, PATCH :id/exit-time', () => {
    /*
     * These three are the only routes the Python agent calls:
     *   - add_message (per-turn persistence)
     *   - trigger_summary (every 5 user turns)
     *   - update_exit_time (on participant_disconnected)
     * Dropping any one reintroduces a flavor of the silent-history bug.
     */
    expect(source).toContain("@Post(':id/messages')");
    expect(source).toContain("@Post(':id/summary')");
    expect(source).toContain("@Patch(':id/exit-time')");
  });

  it('delegates to FreetalkService methods (no duplicate logic)', () => {
    /*
     * Service has caching + invalidation + validation. Re-implementing
     * any of that inline would drift. Lock straight pass-through.
     */
    expect(source).toContain('this.freetalkService.addMessage(');
    expect(source).toContain('this.freetalkService.summarizeLatest(');
    expect(source).toContain('this.freetalkService.updateExitTime(');
  });

  it('module wires the controller alongside the user-facing one', () => {
    /*
     * Both controllers must register. If the new one is dropped from
     * the module's `controllers` array, Nest silently skips it →
     * back to 401 on every persist call.
     */
    const MODULE_PATH = path.join(__dirname, '..', 'freetalk.module.ts');
    const mod = fs.readFileSync(MODULE_PATH, 'utf8');
    expect(mod).toContain(
      "import { InternalFreetalkController } from './controllers/internal-freetalk.controller'",
    );
    expect(mod).toMatch(
      /controllers:\s*\[\s*FreetalkController,\s*InternalFreetalkController\s*\]/,
    );
  });
});
