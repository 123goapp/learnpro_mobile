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

/**
 * 2026-06-14 — [Process/Leaderboard] thiếu AVATAR → FE không hiển thị ảnh ranker.
 * getTopRankers + getRankInfo trả thêm field `avatar` (users.avatar_url). Additive.
 */
describe('RankService — leaderboard avatar (regression)', () => {
  it('resolve avatar từ users.avatar_url qua userRepo (helper resolveAvatarMap)', () => {
    expect(SVC).toContain('private async resolveAvatarMap(');
    expect(SVC).toContain('this.userRepo.find({');
    expect(SVC).toMatch(/select:\s*\['id',\s*'avatarUrl'\]/);
    expect(SVC).toContain('u.avatarUrl ?? null');
  });

  it('topRankers trả field avatar', () => {
    expect(SVC).toMatch(/avatar:\s*avatarMap\.get\(r\.userId\)\s*\?\?\s*null/);
  });

  it('getRankInfo trả avatar + name của chính user (hàng vị trí của bạn)', () => {
    expect(SVC).toContain('avatar: selfAvatar');
    expect(SVC).toMatch(/name:\s*selfProfile\?\.name\s*\?\?\s*null/);
  });
});
