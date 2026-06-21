/**
 * 2026-06-21 (P2 — IDOR rộng). SelfUserBodyGuard: như SelfUserGuard nhưng CHỈ so body/query
 * userId (bỏ params) — cho route có `:id` là id TÀI NGUYÊN. + source-lock wiring P2a (batch A):
 * Coin/Streak/Rank/LessonHistory class-level (AuthGuard, SelfUserGuard); Profile/Survey per-method
 * route `user/:userId`; main.ts wire OwnershipShadowInterceptor.
 */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { SelfUserBodyGuard } from './self-user-body.guard';

function ctx(user: unknown, body?: unknown, query?: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user, body, query, params: { id: 'RESOURCE-123' } }) }),
  } as unknown as ExecutionContext;
}

describe('SelfUserBodyGuard (chỉ body/query, né bẫy :id tài nguyên)', () => {
  const guard = new SelfUserBodyGuard();
  const UID = 'fd0819fa-ecfb-41ab-9b33-8bc9f64692ca';
  const OTHER = 'a24f031f-2b34-4430-9336-77ca0a3f6520';

  it('cho qua khi sub === body.userId (DÙ params.id là id tài nguyên khác)', () => {
    expect(guard.canActivate(ctx({ sub: UID }, { userId: UID }))).toBe(true);
  });
  it('cho qua khi sub === query.userId', () => {
    expect(guard.canActivate(ctx({ sub: UID }, undefined, { userId: UID }))).toBe(true);
  });
  it('CHẶN khi sub !== body.userId → Forbidden', () => {
    expect(() => guard.canActivate(ctx({ sub: UID }, { userId: OTHER }))).toThrow(ForbiddenException);
  });
  it('CHẶN khi KHÔNG có body/query userId (KHÔNG lấy params.id) → Forbidden', () => {
    expect(() => guard.canActivate(ctx({ sub: UID }))).toThrow(ForbiddenException);
  });
  it('admin (keyadmin) bypass', () => {
    expect(guard.canActivate(ctx({ role: 'admin' }, { userId: OTHER }))).toBe(true);
  });
});

const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');

describe('P2a IDOR wiring (source-lock)', () => {
  it('Coin/Streak/Rank/LessonHistory: class-level @UseGuards(AuthGuard, SelfUserGuard)', () => {
    const files = [
      ['..', '..', 'modules', 'coin', 'controllers', 'coin.controller.ts'],
      ['..', '..', 'modules', 'streak', 'controllers', 'streak.controller.ts'],
      ['..', '..', 'modules', 'rank', 'controllers', 'rank.controller.ts'],
      ['..', '..', 'modules', 'history', 'controllers', 'lesson-history.controller.ts'],
    ];
    for (const f of files) {
      const src = read(...f);
      expect(src).toContain('SelfUserGuard');
      expect(src).toMatch(/@UseGuards\(AuthGuard,\s*SelfUserGuard\)/);
    }
  });

  it('Profile: 5 route user/:userId có @UseGuards(SelfUserGuard); KHÔNG gắn lên :id/findAll/create', () => {
    const src = read('..', '..', 'modules', 'profile', 'controllers', 'profile.controller.ts');
    expect((src.match(/@UseGuards\(SelfUserGuard\)/g) || []).length).toBe(5);
    // các route :id (update/remove/findOne) KHÔNG được gắn (tránh :id có thể là profile-id)
    expect(src).toMatch(/@UseGuards\(SelfUserGuard\)[\s\S]*?updateByUserId/);
  });

  it('Survey: 4 route user/:userId|create-plan có @UseGuards(SelfUserGuard)', () => {
    const src = read('..', '..', 'modules', 'survey', 'controllers', 'survey.controller.ts');
    expect((src.match(/@UseGuards\(SelfUserGuard\)/g) || []).length).toBe(4);
  });

  it('main.ts wire OwnershipShadowInterceptor (quan sát, không chặn)', () => {
    const src = read('..', '..', 'main.ts');
    expect(src).toContain('new OwnershipShadowInterceptor()');
  });
});

describe('P2b IDOR wiring (source-lock)', () => {
  const m = (...p: string[]) => read('..', '..', 'modules', ...p);
  it('chat-roleplay-livekit: 7 route userId có SelfUserBodyGuard', () => {
    const src = m('chat-roleplay-livekit', 'controllers', 'chat-roleplay-livekit.controller.ts');
    expect((src.match(/@UseGuards\(SelfUserBodyGuard\)/g) || []).length).toBe(7);
  });
  it('payment: class-level AuthGuard + SelfUserGuard (:userId)', () => {
    expect(m('payment', 'controllers', 'payment.controller.ts')).toMatch(
      /@UseGuards\(AuthGuard,\s*SelfUserGuard\)/,
    );
  });
  it('learning: 3 route userId có SelfUserBodyGuard (resume/demo/hint)', () => {
    expect((m('learning', 'learning.controller.ts').match(/@UseGuards\(SelfUserBodyGuard\)/g) || []).length).toBe(3);
  });
  it('evaluation: 2 route JSON có SelfUserBodyGuard (KHÔNG gắn multipart speak/roleplay/demo)', () => {
    const src = m('evaluation', 'controllers', 'evaluation.controller.ts');
    expect((src.match(/@UseGuards\(SelfUserBodyGuard\)/g) || []).length).toBe(2);
    // multipart routes (FileInterceptor) KHÔNG được gắn (multer chạy sau guard → body chưa parse)
    expect(src).toContain("FileInterceptor('file'");
  });
  it('folder: 3 route userId-required có SelfUserBodyGuard', () => {
    expect((m('folder', 'controllers', 'folder.controller.ts').match(/@UseGuards\(SelfUserBodyGuard\)/g) || []).length).toBe(3);
  });
});
