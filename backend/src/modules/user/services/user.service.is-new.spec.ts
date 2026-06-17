/**
 * Regression (2026-06-15) — [User] FE gọi PATCH /users/user/isnew/:userId để tắt
 * cờ "user mới" sau lần đầu vào app, NHƯNG BE thiếu route → 404 → `users.is_new`
 * kẹt = true vĩnh viễn (auth.service chỉ đọc, không bao giờ tắt) → user luôn bị
 * coi là mới.
 *
 * Fix: thêm endpoint khớp contract iOS (ProfileService.updateUserIsNew):
 *   PATCH /users/user/isnew/:userId, body { isNew: boolean },
 *   response { success, message, data: { id, isNew } }.
 *
 * Source-lock (DI-nặng → quét source thay vì bootstrap).
 */
import * as fs from 'fs';
import * as path from 'path';

describe('User isNew endpoint (regression)', () => {
  const CTRL = fs.readFileSync(
    path.join(__dirname, '..', 'controllers', 'user.controller.ts'),
    'utf8',
  );
  const SVC = fs.readFileSync(path.join(__dirname, 'user.service.ts'), 'utf8');
  const DTO = fs.readFileSync(
    path.join(__dirname, '..', 'dtos', 'update-is-new.dto.ts'),
    'utf8',
  );

  it('Controller có route PATCH user/isnew/:userId khớp path FE', () => {
    expect(CTRL).toContain("@Patch('user/isnew/:userId')");
    expect(CTRL).toMatch(/updateIsNew\(\s*@Param\('userId'\)\s*\w+:\s*string,\s*@Body\(\)\s*\w+:\s*UpdateIsNewDto/);
    expect(CTRL).toContain('this.userService.updateIsNew(');
  });

  it('Route literal đặt TRƯỚC @Patch(:id) (tránh nuốt nhầm)', () => {
    const idxIsNew = CTRL.indexOf("@Patch('user/isnew/:userId')");
    const idxId = CTRL.indexOf("@Patch(':id')");
    expect(idxIsNew >= 0 && idxIsNew < idxId).toBe(true);
  });

  it('Service updateIsNew set is_new + trả data {id, isNew} + invalidate cache', () => {
    const i = SVC.indexOf('async updateIsNew(');
    expect(i).toBeGreaterThan(0);
    const body = SVC.slice(i, i + 700);
    expect(body).toContain('user.isNew = isNew');
    expect(body).toContain('this.userRepository.save(user)');
    expect(body).toContain('invalidateUserAggregates(id)');
    expect(body).toMatch(/data:\s*\{\s*id:\s*user\.id,\s*isNew:\s*user\.isNew\s*\}/);
  });

  it('DTO body { isNew: boolean } validate @IsBoolean', () => {
    expect(DTO).toContain('isNew: boolean');
    expect(DTO).toContain('@IsBoolean()');
  });
});
