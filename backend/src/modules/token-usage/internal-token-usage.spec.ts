/**
 * Token-usage instrument (2026-06-20, kiến trúc B) — backend half.
 *
 * Source-lock (DI-heavy controller → scan source by convention) + a behavioral
 * lock on the best-effort service. Contract:
 * HANDOFF_LEARNPRO_token_usage_instrument.md PHẦN 1+2.
 */
import * as fs from 'fs';
import * as path from 'path';

import { TokenUsageService } from './services/token-usage.service';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, rel), 'utf8');

describe('Internal token-usage endpoint (source-lock)', () => {
  const CTRL = read('controllers/internal-token-usage.controller.ts');
  const SVC = read('services/token-usage.service.ts');
  const ENT = read('entities/ai-token-usage.entity.ts');
  const DTO = read('dtos/record-token-usage.dto.ts');
  const MOD = read('token-usage.module.ts');

  it('controller: @Post() + InternalAgentGuard + path internal/token-usage', () => {
    expect(CTRL).toMatch(/@Controller\(['"]internal\/token-usage['"]\)/);
    expect(CTRL).toContain('@UseGuards(InternalAgentGuard)');
    expect(CTRL).toMatch(/@Post\(\)/);
    expect(CTRL).toContain('this.tokenUsageService.record(');
    // same guard source as the evaluation internal endpoint
    expect(CTRL).toContain(
      "@modules/agent-context/guards/internal-agent.guard",
    );
  });

  it('entity: snake_case columns (chống lặp bug camelCase §6) + v3 kind/request_count', () => {
    expect(ENT).toContain("@Entity('ai_token_usage')");
    for (const col of [
      'user_id',
      'kind',
      'conversation_id',
      'llm_prompt_tokens',
      'llm_completion_tokens',
      'llm_cached_tokens',
      'tts_characters',
      'stt_audio_seconds',
      'request_count',
      'session_started_at',
      'created_at',
    ]) {
      expect(ENT).toContain(`name: '${col}'`);
    }
  });

  it('dto: chỉ feature bắt buộc, còn lại optional (lenient — không 422 khi thiếu)', () => {
    // feature có @IsString NHƯNG KHÔNG @IsOptional ngay trước
    expect(DTO).toMatch(/@IsString\(\)\s*\n\s*feature/);
    for (const f of [
      'userId',
      'lessonId',
      'llmPromptTokens',
      'sttAudioSeconds',
      'sessionStartedAt',
    ]) {
      expect(DTO).toMatch(new RegExp(`@IsOptional\\(\\)[\\s\\S]{0,120}${f}\\?:`));
    }
  });

  it('service: best-effort — có try/catch nuốt lỗi, KHÔNG throw', () => {
    expect(SVC).toContain('this.repo.insert(');
    expect(SVC).toMatch(/try\s*\{/);
    expect(SVC).toMatch(/catch\s*\(/);
    expect(SVC).not.toMatch(/\bthrow\b/);
  });

  it('module: forFeature(AiTokenUsage) + đăng ký controller', () => {
    expect(MOD).toContain('TypeOrmModule.forFeature([AiTokenUsage])');
    expect(MOD).toContain('InternalTokenUsageController');
    expect(MOD).toContain('TokenUsageService');
  });
});

describe('TokenUsageService.record (behavioral)', () => {
  it('map dto → entity props + default 0 cho usage thiếu, null cho id thiếu', async () => {
    // Plain capturing closure (repo's custom jest typing has no .mock.calls).
    let calls = 0;
    let row: any = null;
    const insert = (r: any) => {
      calls += 1;
      row = r;
      return Promise.resolve();
    };
    const svc = new TokenUsageService({ insert } as any);

    await svc.record({
      feature: 'learnpath',
      userId: 'u1',
      llmPromptTokens: 10,
      sttAudioSeconds: 3.5,
    } as any);

    expect(calls).toBe(1);
    expect(row.feature).toBe('learnpath');
    expect(row.userId).toBe('u1');
    expect(row.llmPromptTokens).toBe(10);
    expect(row.sttAudioSeconds).toBe(3.5);
    expect(row.llmCompletionTokens).toBe(0); // default
    expect(row.llmCachedTokens).toBe(0);
    expect(row.ttsCharacters).toBe(0);
    expect(row.lessonId).toBeNull();
    expect(row.conversationId).toBeNull();
    expect(row.sessionStartedAt).toBeNull();
    expect(row.kind).toBe('agent'); // v3 default
    expect(row.requestCount).toBe(1); // v3 default
  });

  it('nuốt lỗi insert (best-effort — KHÔNG throw)', async () => {
    const insert = () => Promise.reject(new Error('db down'));
    const svc = new TokenUsageService({ insert } as any);
    const outcome = await svc
      .record({ feature: 'freetalk' } as any)
      .then(() => 'resolved')
      .catch(() => 'threw');
    expect(outcome).toBe('resolved');
  });
});

describe('In-process backend writers (source-lock) — #4 LLM wrapper, #5 Azure', () => {
  const mod = path.join(__dirname, '..');
  const OPENAI = fs.readFileSync(
    path.join(mod, 'openai', 'services', 'openai.service.ts'),
    'utf8',
  );
  const OPENAI_MOD = fs.readFileSync(
    path.join(mod, 'openai', 'openai.module.ts'),
    'utf8',
  );
  const AZURE = fs.readFileSync(
    path.join(mod, 'azure-pronunciation', 'services', 'azure-pronunciation.service.ts'),
    'utf8',
  );
  const AZURE_MOD = fs.readFileSync(
    path.join(mod, 'azure-pronunciation', 'azure-pronunciation.module.ts'),
    'utf8',
  );

  it('#4 openai.service ghi LLM usage in-process (kind=llm) qua TokenUsageService', () => {
    expect(OPENAI).toContain('TokenUsageService');
    expect(OPENAI).toContain('recordLlmUsage');
    expect(OPENAI).toContain("kind: 'llm'");
    // streaming usage requires the include_usage chunk
    expect(OPENAI).toContain('include_usage: true');
    expect(OPENAI_MOD).toContain('TokenUsageModule');
  });

  it('#5 azure-pronunciation ghi azure usage (kind=azure, azure-pronunciation, speak_pron)', () => {
    expect(AZURE).toContain('TokenUsageService');
    expect(AZURE).toContain("kind: 'azure'");
    expect(AZURE).toContain("sttModel: 'azure-pronunciation'");
    expect(AZURE).toContain("feature: 'speak_pron'");
    expect(AZURE_MOD).toContain('TokenUsageModule');
  });
});
