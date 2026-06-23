/**
 * 2026-06-23 — Chống "số coin Home cập nhật TRỄ (một lúc sau)" sau khi nhận gift LearnPath
 * Tab1/Tab3. Root cause (VERIFIED DEV): `findByUserId` (GET /profiles/user/:userId =
 * getUserProfile FE) cache `balance` trong key `profile:user` (TTL 60s) → read-then-cache
 * race phục vụ balance CŨ tới ~60s → Home (getUserProfile→setUserProfile) ghi đè số gift vừa
 * set → coin cũ. Fix: đọc `balance` TƯƠI ngoài cache + override. Source-lock chống tái cache.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

describe('ProfileService.findByUserId — balance fresh-read (chống stale coin Home)', () => {
  const src = readFileSync(join(__dirname, 'profile.service.ts'), 'utf8');
  const fnStart = src.indexOf('async findByUserId(');
  // thân findByUserId (tới method kế) — khẳng định override NẰM TRONG hàm này
  const fnBody = src.slice(fnStart, src.indexOf('countFinishedLessons'));

  it('có fresh-read users.balance (select 1 cột) + override profile.balance', () => {
    expect(fnStart).toBeGreaterThan(-1);
    // fresh read ĐÚNG balance (regex kết thúc ngay sau 'balance' → KHÔNG khớp select cache
    // `['id','balance','time','paymentStatus']`)
    expect(fnBody).toMatch(/select:\s*\[\s*'id',\s*'balance'\s*\]/);
    expect(fnBody).toContain(
      "(profile as { balance?: number }).balance = Math.round(Number(freshUser.balance",
    );
  });

  it('fresh-read đứng SAU getOrSet cache (override giá trị cache, không phục vụ stale)', () => {
    const cacheIdx = fnBody.indexOf('CacheTtlRegistry.profile()');
    const freshIdx = fnBody.indexOf('freshUser');
    expect(cacheIdx).toBeGreaterThan(-1);
    expect(freshIdx).toBeGreaterThan(cacheIdx);
  });

  it('mirror pattern fresh-read của premiumTrial/freeDailyLimit (cùng triết lý không-cache field biến động)', () => {
    expect(fnBody).toContain('getPremiumTrialState');
    expect(fnBody).toContain('getFreeDailyLimitState');
  });
});
