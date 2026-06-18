/**
 * Regression (2026-06-17) — [Custom RolePlay] giọng TTS của AI KHÔNG khớp Character
 * user chọn khi TẠO custom roleplay. Trước đây getRoleplayContext chỉ trả
 * `roleplay.openaiVoice` (NULL với custom) → agent rớt về 1 giọng mặc định cho MỌI
 * custom roleplay. Fix: resolve block `tts` từ `roleplay.characterId` (giọng của
 * Character đã chọn) cho custom; curriculum giữ scenario voice. Agent đọc
 * `tts.openaiVoice`.
 *
 * Source-pattern (no DI bootstrap) — như agent-context.service.spec.ts.
 */
import * as fs from 'fs';
import * as path from 'path';

describe('AgentContextService.getRoleplayContext — TTS voice per chosen Character', () => {
  const SERVICE_PATH = path.join(__dirname, 'agent-context.service.ts');
  let m = '';

  beforeAll(() => {
    const source = fs.readFileSync(SERVICE_PATH, 'utf8');
    const startIdx = source.indexOf('async getRoleplayContext(');
    expect(startIdx).toBeGreaterThan(0);
    const tail = source.slice(startIdx);
    const endMatch = tail.match(/\n {2}}\n/);
    expect(endMatch).not.toBeNull();
    // Strip comments so prose doesn't satisfy code assertions.
    m = tail
      .slice(0, endMatch!.index! + 4)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  });

  it('resolves the tts voice from the chosen Character for custom roleplay', () => {
    expect(m).toContain('roleplay.isCustom && roleplay.characterId');
    expect(m).toContain('this.characterRepo.findOne');
    expect(m).toContain('id: roleplay.characterId');
    expect(m).toContain('this.userRepo.findOne'); // for premium status
    expect(m).toContain('this.resolveTutorTts(user, character)');
  });

  it('keeps the per-scenario openaiVoice for curriculum roleplay', () => {
    expect(m).toContain("provider: 'openai'");
    expect(m).toContain('openaiVoice: roleplay.openaiVoice');
  });

  it('returns the tts block to the agent', () => {
    expect(m).toContain('tts,');
  });
});
