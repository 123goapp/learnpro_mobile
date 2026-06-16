import { CharacterUnlockType } from '../../../common/enums/character-unlock-type.enum';

/**
 * Thứ tự hiển thị màn ĐỔI CHARACTER (user yêu cầu 2026-06-16):
 *   0. Free              — active, unlockType = FREE
 *   1. Unlocked          — active, đã sở hữu (isUnlocked) nhưng KHÔNG phải free
 *   2. Premium           — active, unlockType = PREMIUM, chưa sở hữu
 *   3. Unlock by Coin    — active, unlockType = COIN, chưa sở hữu
 *   4. Chưa đến hạn Active — isActive = false (lịch phát hành tương lai / disabled) → CUỐI
 *
 * Lưu ý: `isActive=false` được xét TRƯỚC mọi loại unlock → tutor chưa tới hạn
 * luôn xuống cuối, bất kể FREE/PREMIUM/COIN.
 */
export interface CharacterSortFields {
  isActive: boolean;
  unlockType: CharacterUnlockType | string | null | undefined;
  isUnlocked: boolean;
  // Ngày phát hành (Active). Dùng để sắp NỘI BỘ nhóm "chưa đến hạn Active".
  // Có thể là Date (entity thô) hoặc chuỗi "yyyy/MM/dd" (sau formatDateByTimezone).
  openDate?: Date | string | null;
}

export function characterSelectionRank(c: CharacterSortFields): number {
  if (!c.isActive) return 4; // chưa đến hạn active → cuối
  if (c.unlockType === CharacterUnlockType.FREE) return 0;
  if (c.isUnlocked) return 1; // đã unlock (premium/coin đã sở hữu), không phải free
  if (c.unlockType === CharacterUnlockType.PREMIUM) return 2;
  return 3; // COIN (và mặc định) chưa sở hữu
}

/** ms của openDate để so sánh tăng dần; null/không hợp lệ → cuối nhóm. */
function openDateOrder(d?: Date | string | null): number {
  if (!d) return Number.POSITIVE_INFINITY;
  const t = d instanceof Date ? d.getTime() : new Date(d).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/**
 * Sắp xếp danh sách character theo 5 nhóm. `Array.prototype.sort` ổn định
 * (Node ≥ 12) → trong cùng nhóm giữ NGUYÊN thứ tự đầu vào (đang là `createdAt`
 * từ buildPagination). NGOẠI LỆ: nhóm "chưa đến hạn Active" (rank 4) sắp theo
 * NGÀY ACTIVE (openDate) TĂNG DẦN — tutor sắp phát hành lên trước, null openDate
 * xuống cuối. Trả mảng mới, không mutate đầu vào.
 */
export function orderCharactersForSelection<T extends CharacterSortFields>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ra = characterSelectionRank(a);
    const rb = characterSelectionRank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 4) {
      const oa = openDateOrder(a.openDate);
      const ob = openDateOrder(b.openDate);
      if (oa !== ob) return oa - ob;
    }
    return 0; // các nhóm khác: giữ ổn định
  });
}
