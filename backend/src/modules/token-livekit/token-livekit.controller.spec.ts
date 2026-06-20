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
    // additive-compatible: conversationId vẫn có mặt dù return thêm field
    // (premiumTrial/freeDailyLimit gate — §1.1 cho phép thêm field).
    expect(body).toMatch(/return\s*\{\s*token,\s*conversationId/);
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

/**
 * Regression lock for the LiveTranslate dispatch + bootstrap (2026-06-02).
 *
 * Two gaps closed when wiring the LiveTranslate feature:
 *   1. `generate-translate` minted a token but NEVER bootstrapped a
 *      conversation, so the Python `agent-livetranslate` worker had no
 *      `conversationId` to persist turns against.
 *   2. `generateTokenTranslate` minted a token but NEVER dispatched an
 *      agent — no `translate-agent` ever joined the room, so the mic
 *      just echoed silence.
 *
 * These tests pin the TRANSLATE bootstrap (mirrors Freetalk) and the
 * explicit dispatch. Source-pattern style — same approach as above and
 * the other backend specs. FE-impact must stay 0 (iOS only decodes
 * `token`; the extra `conversationId` is additive).
 */
describe('TokenLiveKitController.generateTokenLivekitTranslate — Translate bootstrap', () => {
  const CTRL_PATH = path.join(__dirname, 'token-livekit.controller.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(CTRL_PATH, 'utf8');
  });

  function getHandlerBody(): string {
    const startIdx = source.indexOf('async generateTokenLivekitTranslate(');
    expect(startIdx).toBeGreaterThan(0);
    const tail = source.slice(startIdx);
    const endMatch = tail.match(/\n  }\n/);
    expect(endMatch).not.toBeNull();
    return tail
      .slice(0, endMatch!.index! + 4)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('auto-creates a TRANSLATE FreetalkHistory when lessonId is missing or non-positive', () => {
    const body = getHandlerBody();
    expect(body).toMatch(/!conversationId\s*\|\|\s*conversationId\s*<=?\s*0/);
    expect(body).toContain('this.freetalkService.createConversation(');
    // Crucially TRANSLATE (not FREETALK) so it lands under the right type.
    expect(body).toContain('type: FreetalkHistoryType.TRANSLATE');
  });

  it('reuses iOS-provided lessonId when present (resume path)', () => {
    const body = getHandlerBody();
    expect(body).toContain('let conversationId = data.lessonId');
  });

  it('forwards the resolved id into generateTokenTranslate as conversationId', () => {
    const body = getHandlerBody();
    expect(body).toMatch(/conversationId,/);
    expect(body).toContain('conversationType: FreetalkHistoryType.TRANSLATE');
  });

  it('throws BadRequestException if create fails', () => {
    const body = getHandlerBody();
    expect(body).toMatch(
      /throw\s+new\s+BadRequestException\(\s*['"]Failed to bootstrap Translate conversation/,
    );
  });

  it('response includes conversationId (additive — iOS only decodes token)', () => {
    const body = getHandlerBody();
    // additive-compatible: conversationId vẫn có mặt dù return thêm field
    // (premiumTrial/freeDailyLimit gate — §1.1 cho phép thêm field).
    expect(body).toMatch(/return\s*\{\s*token,\s*conversationId/);
  });
});

/**
 * Regression lock for the explicit translate-agent dispatch in
 * `generateTokenTranslate` (src/share/utils/aes-function.ts).
 */
describe('aes-function.generateTokenTranslate — dispatch + metadata', () => {
  const AES_PATH = path.join(
    __dirname,
    '..',
    '..',
    'share',
    'utils',
    'aes-function.ts',
  );
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(AES_PATH, 'utf8');
  });

  function getFnBody(): string {
    const startIdx = source.indexOf('export async function generateTokenTranslate(');
    expect(startIdx).toBeGreaterThan(0);
    const tail = source.slice(startIdx);
    // Function ends at the next top-level `export async function` or EOF.
    const nextFn = tail.indexOf('export async function', 1);
    return (nextFn > 0 ? tail.slice(0, nextFn) : tail)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('declares the translate-agent name constant', () => {
    expect(source).toContain("const TRANSLATE_AGENT_NAME = 'translate-agent'");
  });

  it('dispatches the translate-agent (without it no worker joins the room)', () => {
    const body = getFnBody();
    expect(body).toContain('createDispatchOnce(');
    expect(body).toContain('agentName: TRANSLATE_AGENT_NAME');
  });

  it('embeds the interpreter direction the agent reads (src_lang / tgt_lang)', () => {
    const body = getFnBody();
    expect(body).toContain('src_lang: sourceLanguage');
    expect(body).toContain('tgt_lang: targetLanguage');
  });

  it('embeds the conversation id so the agent persists turns to the right row', () => {
    const body = getFnBody();
    expect(body).toMatch(/conversation_id:\s*conversationId/);
  });

  it('uses the dedicated translate LiveKit creds', () => {
    const body = getFnBody();
    expect(body).toContain("getRequiredEnv('LIVEKIT_TRANSLATE_API_KEY')");
    expect(body).toContain("getRequiredEnv('LIVEKIT_TRANSLATE_API_SECRET')");
    expect(body).toContain("getRequiredEnv('LIVEKIT_TRANSLATE_WS_URL')");
  });
});
