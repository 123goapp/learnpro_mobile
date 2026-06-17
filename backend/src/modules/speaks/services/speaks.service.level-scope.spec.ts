/**
 * Regression (2026-06-14) — [Speak Bottombar] đổi Level trong Profile thì thống kê
 * Tổng phải học / Đã hoàn thành / Còn lại KHÔNG đổi theo level mới.
 *
 * 2 nguyên nhân:
 *  (1) findAll lấy maxLevel = Math.max(profile.level, currentLevel). currentLevel
 *      có thể STALE (iOS picker chỉ ghi `level`) → HẠ level không revert (stats kẹt
 *      ở level cao cũ). Phải scope theo profile.level (ƯU TIÊN), như §6 2026-06-11.
 *  (2) speakList cache theo query (KHÔNG theo level); invalidateProfile (gọi khi đổi
 *      level qua updateByUserId) KHÔNG xoá cache speak → stats stale tới khi TTL hết.
 *
 * Source-lock (no DI bootstrap).
 */
import * as fs from 'fs';
import * as path from 'path';

describe('Speak Bottombar — stats scope theo profile.level (regression)', () => {
  const SVC = fs.readFileSync(path.join(__dirname, 'speaks.service.ts'), 'utf8');
  const INVAL = fs.readFileSync(
    path.join(__dirname, '..', '..', '..', 'common', 'cache', 'cache-invalidation.service.ts'),
    'utf8',
  );

  it('findAll: maxLevel theo profile.level (ưu tiên), KHÔNG Math.max với currentLevel', () => {
    const i = SVC.indexOf('async findAll(');
    expect(i).toBeGreaterThan(0);
    const body = SVC.slice(i, i + 1400);
    // pattern CŨ gây "hạ level không revert" phải biến mất
    expect(body).not.toContain('Math.max(minLevel, currentLevel)');
    // maxLevel ưu tiên selectedLevel (= profile.level)
    expect(body).toMatch(
      /maxLevel\s*=\s*[\s\S]*?selectedLevel[\s\S]*?>\s*0[\s\S]*?\?\s*selectedLevel/,
    );
  });

  it('invalidateProfile xoá cache speakList (đổi level → stats tính lại)', () => {
    const i = INVAL.indexOf('async invalidateProfile(');
    expect(i).toBeGreaterThan(0);
    const body = INVAL.slice(i, i + 1300);
    expect(body).toContain('speakListPattern()');
  });
});
