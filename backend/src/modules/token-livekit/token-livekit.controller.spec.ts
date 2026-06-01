/**
 * Regression lock for the Freetalk token bootstrap fix (2026-06-01).
 *
 * The bug: iOS calls `POST /token-livekit/generate` WITHOUT `lessonId`
 * for a fresh Freetalk session (the conversation doesn't exist yet on
 * its side). Backend used to embed `lessonId=undefined` into the
 * LiveKit metadata → Python `agent-freetalk` worker saw
 * `conversationId=0` → "Missing required dispatch metadata" → session
 * aborted → AI silent.
 *
 * Fix: controller auto-creates a FreetalkHistory when iOS doesn't
 * provide one, then forwards the new id. These tests pin:
 *   - the auto-create branch when lessonId is missing / 0 / negative
 *   - the pass-through branch when iOS sends a real lessonId (resume)
 *   - the response shape includes `conversationId` so iOS can use it
 *     for follow-up calls.
 *
 * Source-pattern style (no NestJS bootstrap) — same approach as the
 * other backend spec files in this codebase.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('TokenLiveKitController.generateTokenLiveKit — Freetalk bootstrap', () => {
  const CTRL_PATH = path.join(
    __dirname,
    'token-livekit.controller.ts',
  );
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(CTRL_PATH, 'utf8');
  });

  function getHandlerBody(): string {
    const startIdx = source.indexOf('async generateTokenLiveKit(');
    expect(startIdx).toBeGreaterThan(0);
    const tail = source.slice(startIdx);
    const endMatch = tail.match(/\n  }\n/);
    expect(endMatch).not.toBeNull();
    return tail
      .slice(0, endMatch!.index! + 4)
      // Strip comments
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('auto-creates a FreetalkHistory when lessonId is missing or non-positive', () => {
    const body = getHandlerBody();
    // The missing / falsy / 0 / negative guard
    expect(body).toMatch(/!conversationId\s*\|\|\s*conversationId\s*<=?\s*0/);
    // Calls FreetalkService.createConversation with FREETALK type
    expect(body).toContain('this.freetalkService.createConversation(');
    expect(body).toContain('type: FreetalkHistoryType.FREETALK');
  });

  it('reuses iOS-provided lessonId when present (resume path)', () => {
    /*
     * If iOS already has a conversation id (re-entering an existing
     * session), we MUST NOT clobber it with a new one — otherwise the
     * memory link breaks and the tutor loses past summaries.
     */
    const body = getHandlerBody();
    expect(body).toContain('let conversationId = data.lessonId');
  });

  it('forwards the resolved id into generateToken as lessonId', () => {
    /*
     * The downstream `generateToken` embeds it into metadata under
     * both `lesson_id` and `conversation_id`. Any drift here breaks
     * the agent's context fetch.
     */
    const body = getHandlerBody();
    expect(body).toMatch(/lessonId:\s*conversationId/);
  });

  it('throws BadRequestException if create fails', () => {
    /*
     * Don't return a half-baked token that the agent will reject.
     * Fail fast so iOS retries.
     */
    const body = getHandlerBody();
    expect(body).toMatch(/throw\s+new\s+BadRequestException\(\s*['"]Failed to bootstrap Freetalk conversation/);
  });

  it('response includes conversationId so iOS can use it for follow-up calls', () => {
    /*
     * iOS Codable currently only decodes `token`, so adding
     * `conversationId` is forward-compatible. When iOS upgrades, it
     * can call `/freetalk/conversations/:id/messages` against the
     * bootstrapped id without doing a separate query.
     */
    const body = getHandlerBody();
    expect(body).toMatch(/return\s*\{\s*token,\s*conversationId\s*\}/);
  });

  it('controller injects FreetalkService via constructor', () => {
    /*
     * Constructor DI is how Nest wires the dependency. If the param
     * is removed, the auto-create call site fails to compile.
     */
    expect(source).toContain(
      "import { FreetalkService } from '@modules/freetalk/services/freetalk.service'",
    );
    expect(source).toMatch(
      /constructor\([\s\S]*?private readonly freetalkService: FreetalkService/,
    );
  });
});
