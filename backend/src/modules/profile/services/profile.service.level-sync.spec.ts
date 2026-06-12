/**
 * Regression lock (2026-06-12) — ĐỒNG BỘ level ↔ currentLevel.
 *
 * Yêu cầu:
 *  1. THỦ CÔNG: user chỉnh level ở Profile → set CẢ level + currentLevel, KHÔNG
 *     check điều kiện (tự do lên/xuống). (`updateByUserId`)
 *  2. AUTO: học đủ điều kiện (gate progresLevel>=100 && %bài>=100 ở evaluation.service)
 *     → cập nhật CẢ `level` LẪN `currentLevel` = mappedLevel, CHỈ nâng LÊN.
 *     (`updateProfileLevelIfNeeded`)
 *
 * Source-lock (ProfileService constructor nhiều dep → khóa theo source như các
 * spec ProfileService khác trong repo).
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'profile.service.ts'), 'utf8');

function block(name: string): string {
  const start = SVC.indexOf(name);
  if (start < 0) throw new Error(`method not found: ${name}`);
  return SVC.slice(start, start + 2200);
}

describe('ProfileService — đồng bộ level ↔ currentLevel', () => {
  describe('AUTO qua level (updateProfileLevelIfNeeded)', () => {
    const fn = block('async updateProfileLevelIfNeeded');

    it('set CẢ level LẪN currentLevel (không chỉ currentLevel)', () => {
      expect(fn).toContain('profile.level = nextLevel;');
      expect(fn).toContain('profile.currentLevel = nextLevel;');
    });

    it('CHỈ nâng LÊN — bỏ qua khi level đạt được <= level hiện tại', () => {
      expect(fn).toContain('target <= baseLevel');
      // base lấy từ level hiện tại (ưu tiên level, fallback currentLevel)
      expect(fn).toMatch(/baseLevel\s*=\s*Number\(profile\.level\s*\?\?\s*profile\.currentLevel/);
    });

    it('giới hạn +1 level/lần (không nhảy cóc): target = min(level, baseLevel + 1)', () => {
      expect(fn).toMatch(/Math\.min\(\s*Number\(level\)\s*,\s*baseLevel\s*\+\s*1\s*\)/);
    });

    it('có invalidate cache profile + user aggregates khi đổi', () => {
      expect(fn).toContain('invalidateProfile');
      expect(fn).toContain('invalidateUserAggregates');
    });
  });

  describe('THỦ CÔNG (updateByUserId) — set currentLevel theo level, KHÔNG check điều kiện', () => {
    const fn = block('async updateByUserId');
    it('payload.level → set profile.currentLevel = payload.level', () => {
      expect(fn).toContain('profile.currentLevel = payload.level;');
    });
  });
});
