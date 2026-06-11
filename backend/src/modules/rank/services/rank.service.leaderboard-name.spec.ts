/**
 * Regression lock (2026-06-11) — Bug 2 [Process/Leaderboard] thiếu tên user.
 *
 * getTopRankers trước chỉ trả userId → FE hiện "Người dùng @ID". Nay resolve
 * display name từ profiles theo userId và trả field `name`.
 * (Logic xếp hạng = totalScore all-time theo CEFR level — GIỮ NGUYÊN, đúng PRD.)
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'rank.service.ts'), 'utf8');

describe('RankService — leaderboard name (Bug 2)', () => {
  it('getTopRankers resolve name từ profiles theo userId', () => {
    expect(SVC).toContain('this.profileRepo.find({');
    expect(SVC).toContain('userId: In(userIds)');
    expect(SVC).toContain('nameMap.get(r.userId)');
  });

  it('topRankers trả field name', () => {
    expect(SVC).toMatch(/name:\s*nameMap\.get\(r\.userId\)\s*\?\?\s*null/);
  });

  it('giữ logic xếp hạng theo totalScore (all-time) per CEFR level', () => {
    expect(SVC).toContain('totalScore');
    expect(SVC).toContain('cefrLevel: level');
  });
});
