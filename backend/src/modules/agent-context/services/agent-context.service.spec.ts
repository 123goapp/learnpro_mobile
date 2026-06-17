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

  it('fetches the Survey + surfaces profile gender/age (personalisation, 2026-06-16)', () => {
    const m = getMethodSource('getFreetalkContext');
    expect(m).toContain('this.surveyRepo');
    expect(m).toContain('survey?.achievement');
    expect(m).toContain('survey?.hobbies');
    expect(m).toContain('profile?.gender');
    expect(m).toContain('profile?.age');
    expect(m).toContain('profile: surveyProfile');
  });

  it('computes GLOBAL last-talk across all FREETALK conversations (not just this one)', () => {
    const m = getMethodSource('getFreetalkContext');
    expect(m).toContain('globalLastTalkAt');
    expect(m).toContain('globalTimeAwayMs');
    expect(m).toContain('type: FreetalkHistoryType.FREETALK');
    // must skip the current conversation when computing the global gap
    expect(m).toContain('if (c.id === conversationId) continue');
  });

  it('computes the learner LOCAL time from users.time_zone (correct part of day)', () => {
    const m = getMethodSource('getFreetalkContext');
    expect(m).toContain('getLocalMoment');
    expect(m).toContain('user?.timeZone');
    expect(m).toContain('localTime: userLocalTime');
    expect(m).toContain('partOfDay');
  });

  it('returns a learningStatus block with My RolePlay (custom) as topic source', () => {
    const m = getMethodSource('getFreetalkContext');
    expect(m).toContain('learningStatus');
    expect(m).toContain('customRoleplays');
    expect(m).toContain('this.roleplayRepo.find');
    expect(m).toContain('isCustom: true');
    expect(m).toContain('recentRoleplays');
    expect(m).toContain('recentLessons');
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

  it('user block surfaces responseLanguage resolved from profile (Bug 3 — Freetalk tutor language)', () => {
    /*
     * Bug 3 (2026-06-05): Freetalk ignored the Tutor-language
     * (`responseLanguage`) setting entirely. The `user` block now carries
     * it, resolved IDENTICALLY to getLearningContext (profile.responseLanguage
     * → profile.nativeLanguage → user.nativeLanguage → 'vi'), so the Freetalk
     * agent can teach/greet in the configured tutor language. Additive only —
     * `nativeLanguage` (the vocab-gloss language) stays a distinct field.
     */
    const m = getMethodSource('getFreetalkContext');
    expect(m).toMatch(
      /responseLanguage:\s*profile\?\.responseLanguage\?\.trim\(\)\s*\|\|\s*profile\?\.nativeLanguage\?\.trim\(\)\s*\|\|\s*user\?\.nativeLanguage\?\.trim\(\)\s*\|\|\s*['"]vi['"]/,
    );
    // nativeLanguage must remain its own field (translation language).
    expect(m).toMatch(
      /nativeLanguage:\s*profile\?\.nativeLanguage\?\.trim\(\)/,
    );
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

/**
 * Regression for the Learning-screen (Tab 1) tutor-greeting bug
 * (2026-06-03): user changes the tutor, but the LearnPath agent still
 * greets as the default "LINA". Root cause: `getLearningContext` never
 * resolved the selected tutor, so the Python agent had no name to use.
 * These tests lock the ADD-only `tutor` block + the
 * `users.selected_character_id` → Character resolution into
 * `getLearningContext`, mirroring the working `getFreetalkContext` path.
 */
describe('AgentContextService.getLearningContext — selected tutor resolution', () => {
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
    return raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('resolves the selected tutor via users.selectedCharacterId (no hardcoded default)', () => {
    const m = getMethodSource('getLearningContext');
    // Pre-existing rename: the local was renamed `user` → `tutorUser` in a
    // prior refactor; the tutor is still resolved via selectedCharacterId.
    expect(m).toContain('tutorUser?.selectedCharacterId');
    expect(m).toContain('this.characterRepo.findOne');
  });

  it('returns a `tutor` block exposing name + persona fields for the agent prompt', () => {
    const m = getMethodSource('getLearningContext');
    // Must surface a `tutor` block keyed off the resolved Character.
    expect(m).toMatch(/tutor:\s*tutor\s*\?/);
    for (const field of [
      'name: tutor.name',
      'personality:',
      'introMessage:',
      'voiceIntro:',
      'responseLanguage:',
    ]) {
      expect(m).toContain(field);
    }
  });

  it('tutor is null when the user has not selected one (agent falls back to LINA)', () => {
    const m = getMethodSource('getLearningContext');
    // The ternary ends with `: null` so the response shape stays stable
    // and the agent can default to "LINA" on the Python side.
    expect(m).toMatch(/tutor:\s*tutor\s*\?[\s\S]*?:\s*null/);
  });
});

/**
 * responseLanguage feature (2026-06-03): the TUTOR teaches/greets in a
 * separate language ("Ngôn ngữ của gia sư") sourced from
 * `profile.responseLanguage`, decoupled from `nativeLanguage` (which is the
 * vocab-meaning translation language). Product rule: when the user has NOT
 * set a tutor language, `responseLanguage` DEFAULTS to `nativeLanguage` so old
 * profiles keep working. The Python LearnPath agent reads
 * `user.responseLanguage` off this context to drive greeting/teaching.
 */
describe('AgentContextService.getLearningContext — responseLanguage on user block', () => {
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
    return raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('user block surfaces responseLanguage (the tutor teaching language)', () => {
    const m = getMethodSource('getLearningContext');
    // Lock the ADD-only key on the `user` block. If it disappears, the agent
    // silently reverts to greeting/teaching in nativeLanguage only.
    expect(m).toContain('responseLanguage:');
    expect(m).toContain('profile.responseLanguage?.trim()');
  });

  it('responseLanguage DEFAULTS to nativeLanguage when unset (old profiles work)', () => {
    const m = getMethodSource('getLearningContext');
    // The product rule: response language falls back to nativeLanguage, then
    // to the 'vi' baseline. Lock the full fallback chain.
    expect(m).toMatch(
      /responseLanguage:\s*profile\.responseLanguage\?\.trim\(\)\s*\|\|\s*profile\.nativeLanguage\?\.trim\(\)\s*\|\|\s*['"]vi['"]/,
    );
  });

  it('nativeLanguage (translation language) stays distinct on the user block', () => {
    const m = getMethodSource('getLearningContext');
    // nativeLanguage must NOT be removed/merged — it is the vocab-gloss language.
    expect(m).toMatch(/nativeLanguage:\s*profile\.nativeLanguage\s*\?\?\s*['"]vi['"]/);
  });
});

/**
 * responseLanguage persistence — ProfileService.updatePreferences must write
 * `payload.responseLanguage` to the profile (additive, only when provided) and
 * echo it back in the response. nativeLanguage and the CharacterOwnership
 * prefs (responseLength/feedbackStyle) must remain untouched by this addition.
 */
describe('ProfileService.updatePreferences — responseLanguage persistence', () => {
  const SERVICE_PATH = path.join(
    __dirname,
    '..',
    '..',
    'profile',
    'services',
    'profile.service.ts',
  );
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  it('persists payload.responseLanguage onto the profile when provided', () => {
    expect(source).toMatch(/if\s*\(payload\.responseLanguage\)\s*\{/);
    expect(source).toMatch(/profile\.responseLanguage\s*=\s*payload\.responseLanguage/);
  });

  it('echoes responseLanguage back in the updatePreferences response data', () => {
    expect(source).toMatch(/responseLanguage:\s*payload\.responseLanguage/);
  });

  it('the DTO accepts an optional free-form responseLanguage string', () => {
    const DTO_PATH = path.join(
      __dirname,
      '..',
      '..',
      'profile',
      'dtos',
      'update-profile-preferences.dto.ts',
    );
    const dto = fs.readFileSync(DTO_PATH, 'utf8');
    expect(dto).toMatch(/responseLanguage\?:\s*string/);
    expect(dto).toContain('@IsOptional()');
  });
});

/**
 * Demo Learning ("Học thử") — getDemoContext (2026-06-03).
 *
 * The `agent-learndemo` worker (registered as `demo-agent`) dispatches with
 * only `{userId, level, native_language}` in job metadata — there is NO
 * lessonId and NO goal. So getDemoContext must resolve the single trial
 * lesson from the user's Survey choices:
 *   - CEFR level ← profiles.currentLevel ?? profiles.level (numeric → CEFR)
 *   - goal       ← surveys.achievement[0] mapped to a demo goal label
 * then look up the unique (cefrLevel, goal) row in `demo_lessons`.
 *
 * Product decision: NO silent guessing. Any unresolvable input → a clear
 * thrown error (data-safe) rather than teaching the wrong material.
 *
 * Source-pattern tests (no DI bootstrap) — same approach as above.
 */
describe('AgentContextService.getDemoContext — survey-resolved trial lesson', () => {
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
    return raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('maps all FIVE survey achievements to their demo goal labels', () => {
    /*
     * The Excel grid keys on these five labels. If a mapping disappears
     * the corresponding learner cohort gets a hard error on "Học thử"
     * instead of their trial lesson. Lock the full table.
     */
    for (const [achievement, goal] of [
      ['Career & Work', 'Workplace Communication'],
      ['Travel & Living Abroad', 'Travel'],
      ['Exams & Academic', 'Academic'],
      ['Confidence & Fluency', 'Self-Development'],
      ['Daily Conversation', 'General / Other'],
    ]) {
      expect(source).toContain(`'${achievement}': '${goal}'`);
    }
  });

  it('maps every numeric Level (A1..C2) to a CEFR code', () => {
    /*
     * profiles.level is the numeric Level enum (1..6). The demo grid keys
     * on CEFR codes. Lock the switch so a renamed enum can't silently drop
     * a level into the `default → null → throw` branch.
     */
    const start = source.indexOf('mapLevelToCefr(');
    expect(start).toBeGreaterThan(0);
    const m = source.slice(start, source.indexOf('mapAchievementToGoal('));
    for (const code of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) {
      expect(m).toContain(`return LevelName.${code}`);
    }
    // No silent guess: unknown level → null (caller throws).
    expect(m).toMatch(/default:\s*[\s\S]*?return null/);
  });

  it('resolves the goal from the FIRST survey achievement', () => {
    const m = getMethodSource('getDemoContext');
    expect(m).toContain('survey.achievement[0]');
    expect(m).toContain('this.mapAchievementToGoal(');
  });

  it('resolves CEFR from currentLevel first, then level (placement wins)', () => {
    const m = getMethodSource('getDemoContext');
    expect(m).toMatch(/profile\.currentLevel\s*\?\?\s*profile\.level/);
    expect(m).toContain('this.mapLevelToCefr(');
  });

  it('looks up the demo lesson by the unique (cefrLevel, goal) pair', () => {
    const m = getMethodSource('getDemoContext');
    expect(m).toMatch(/this\.demoLessonRepo\.findOne\(\{\s*where:\s*\{\s*cefrLevel,\s*goal\s*\}/);
  });

  it('THROWS (no silent guess) when profile / survey / goal / lesson missing', () => {
    /*
     * Decision 2026-06-03 ("Hỏi/Báo lỗi"): every unresolvable branch must
     * throw a clear error so the agent surfaces a real problem instead of
     * teaching arbitrary content. Lock all four throw sites.
     */
    const m = getMethodSource('getDemoContext');
    expect(m).toMatch(/if\s*\(!profile\)\s*\{[\s\S]*?throw new NotFoundException/);
    expect(m).toMatch(/if\s*\(!survey\)\s*\{[\s\S]*?throw new NotFoundException/);
    expect(m).toMatch(/if\s*\(!cefrLevel\)\s*\{[\s\S]*?throw new BadRequestException/);
    expect(m).toMatch(/if\s*\(!goal\)\s*\{[\s\S]*?throw new BadRequestException/);
    expect(m).toMatch(/if\s*\(!demo\)\s*\{[\s\S]*?throw new NotFoundException/);
  });

  it('returns a `demo` block with phrase + all teaching variables', () => {
    /*
     * The DemoLearn 5-step prompt injects these variables ({{phrase}},
     * {{meaning}}, {{situation}}, {{keywords}}, {{grammar}}, {{expansion}},
     * {{hook}}). Losing any key leaves an empty slot in the prompt.
     */
    const m = getMethodSource('getDemoContext');
    expect(m).toMatch(/demo:\s*\{[\s\S]*?phrase:\s*demo\.phrase/);
    for (const field of [
      'cefrLevel:',
      'goal:',
      'topic:',
      'title:',
      'meaning:',
      'situation:',
      'keywords:',
      'grammar:',
      'expansion:',
      'hook:',
    ]) {
      expect(m).toContain(field);
    }
  });

  it('user block surfaces responseLanguage defaulting to nativeLanguage', () => {
    const m = getMethodSource('getDemoContext');
    expect(m).toMatch(
      /responseLanguage:\s*profile\.responseLanguage\?\.trim\(\)\s*\|\|\s*profile\.nativeLanguage\?\.trim\(\)\s*\|\|\s*['"]vi['"]/,
    );
    // The resolved CEFR + goal ride back so the worker can render {{level}}.
    expect(m).toMatch(/level:\s*cefrLevel/);
    expect(m).toMatch(/goal,/);
  });

  it('resolves the selected tutor (no hardcoded persona)', () => {
    const m = getMethodSource('getDemoContext');
    expect(m).toContain('user?.selectedCharacterId');
    expect(m).toContain('this.characterRepo.findOne');
    // tutor null-safe so the agent defaults to "Nova".
    expect(m).toMatch(/tutor:\s*tutor\s*\?[\s\S]*?:\s*null/);
  });

  it('controller exposes the internal GET /demo route behind the guard', () => {
    const CONTROLLER_PATH = path.join(
      __dirname,
      '..',
      'controllers',
      'agent-context.controller.ts',
    );
    const ctrl = fs.readFileSync(CONTROLLER_PATH, 'utf8');
    expect(ctrl).toContain("@Get('demo')");
    expect(ctrl).toContain('getDemoContext');
    expect(ctrl).toContain('@UseGuards(InternalAgentGuard)');
  });

  it('module registers the Survey + DemoLesson repositories', () => {
    const MODULE_PATH = path.join(__dirname, '..', 'agent-context.module.ts');
    const mod = fs.readFileSync(MODULE_PATH, 'utf8');
    expect(mod).toContain('Survey');
    expect(mod).toContain('DemoLesson');
    expect(mod).toMatch(/forFeature\(\[[\s\S]*?DemoLesson[\s\S]*?\]\)/);
  });
});

/**
 * 2026-06-14: ElevenLabs hết quota → tutor Premium mất tiếng. resolveTutorTts giờ
 * LUÔN trả `openaiVoice` (giọng OpenAI tương ứng tutor theo gender) để agent dựng
 * FallbackAdapter([ElevenLabs, OpenAI(openaiVoice)]) — ElevenLabs lỗi/quota lúc
 * synth tự rớt OpenAI, không mất tiếng.
 */
describe('AgentContextService — TTS fallback ElevenLabs → OpenAI (regression)', () => {
  const SERVICE_PATH = path.join(__dirname, 'agent-context.service.ts');
  let source = '';
  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  it('resolveTutorTts LUÔN trả openaiVoice (cả nhánh openai lẫn elevenlabs)', () => {
    const i = source.indexOf('private resolveTutorTts(');
    expect(i).toBeGreaterThan(0);
    const body = source.slice(i, i + 1600);
    expect(body).toContain('const openaiVoice = this.resolveTutorOpenAiVoice(tutor)');
    expect(body).toMatch(/provider: 'openai', voice: null, openaiVoice/);
    expect(body).toMatch(/provider: 'elevenlabs', voice: code, openaiVoice/);
  });

  it('resolveTutorOpenAiVoice ưu tiên cột openai_voice, fallback gender + hash tên', () => {
    const i = source.indexOf('private resolveTutorOpenAiVoice(');
    expect(i).toBeGreaterThan(0);
    const body = source.slice(i, i + 1000);
    // 1) ưu tiên giọng pin sẵn per-tutor (cột characters.openai_voice) + validate
    expect(body).toContain('tutor?.openaiVoice');
    expect(body).toMatch(/VALID\s*=\s*new Set\(/);
    // 2) fallback gender + hash tên
    expect(body).toContain('Gender.MALE');
    expect(body).toMatch(/FEMALE\s*=\s*\[/);
    expect(body).toMatch(/MALE\s*=\s*\[/);
    expect(body).toContain('charCodeAt');
  });
});
