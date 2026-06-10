/**
 * Regression lock (2026-06-10) — RESET không tụt điểm Home (stale summary).
 *
 * Bug: các path reset PARTIAL (resetLesson / reset Speak lẻ / reset RolePlay lẻ)
 * XOÁ raw `evaluation_histories` nhưng KHÔNG tính lại `user_evaluation_summaries`
 * → Home đọc giá trị cũ (vd vocab vẫn 100 dù đã xoá bài). (Path xoá-toàn-bộ
 * `deleteLearningProgress` tự xoá luôn UserEvaluationSummary nên KHÔNG stale.)
 *
 * Fix: event-emitter (tránh circular-dep EvaluationModule ↔ Speaks/History/User).
 * - app.module bật `EventEmitterModule.forRoot()`.
 * - 3 entry reset emit `user.summary.recompute` {userId}.
 * - EvaluationService `@OnEvent('user.summary.recompute')` → refreshUserSummary →
 *   recompute từ raw còn lại → điểm tụt đúng.
 *
 * Source-scan lock để future refactor không bỏ event/listener.
 */
import * as fs from 'fs';
import * as path from 'path';

const read = (p: string) => fs.readFileSync(path.join(__dirname, p), 'utf8');
const EVENT = 'user.summary.recompute';

describe('Reset → recompute Home skill (event-emitter)', () => {
  it('app.module bật EventEmitterModule.forRoot()', () => {
    const app = read('../../../app.module.ts');
    expect(app).toContain("@nestjs/event-emitter");
    expect(app).toContain('EventEmitterModule.forRoot()');
  });

  it('EvaluationService có @OnEvent listener gọi refreshUserSummary', () => {
    const svc = read('./evaluation.service.ts');
    expect(svc).toContain(`@OnEvent('${EVENT}'`);
    expect(svc).toContain('handleUserSummaryRecompute');
    expect(svc).toContain('this.refreshUserSummary(userId)');
  });

  it('resetLesson emit event recompute', () => {
    const s = read('../../lessons/services/lessons.service.ts');
    expect(s).toContain(`this.eventEmitter.emit('${EVENT}', { userId })`);
  });

  it('reset Speak lẻ (controller) emit event recompute', () => {
    const s = read('../../speaks/controllers/speaks.controller.ts');
    expect(s).toContain(`this.eventEmitter.emit('${EVENT}'`);
  });

  it('reset RolePlay lẻ (controller) emit event recompute', () => {
    const s = read('../../chat-roleplay-livekit/controllers/chat-roleplay-livekit.controller.ts');
    expect(s).toContain(`this.eventEmitter.emit('${EVENT}'`);
  });
});
