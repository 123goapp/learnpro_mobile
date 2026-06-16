import { CharacterUnlockType } from '../../../common/enums/character-unlock-type.enum';
import { characterSelectionRank, orderCharactersForSelection } from './character-sort.util';

const mk = (
  id: string,
  unlockType: CharacterUnlockType,
  isUnlocked: boolean,
  isActive = true,
) => ({ id, unlockType, isUnlocked, isActive });

describe('character-sort (màn đổi Character, 2026-06-16)', () => {
  it('rank: Free(0) < Unlocked(1) < Premium(2) < Coin(3) < notActive(4)', () => {
    expect(characterSelectionRank(mk('free', CharacterUnlockType.FREE, true))).toBe(0);
    expect(characterSelectionRank(mk('coinOwned', CharacterUnlockType.COIN, true))).toBe(1);
    expect(characterSelectionRank(mk('premOwned', CharacterUnlockType.PREMIUM, true))).toBe(1);
    expect(characterSelectionRank(mk('premLocked', CharacterUnlockType.PREMIUM, false))).toBe(2);
    expect(characterSelectionRank(mk('coinLocked', CharacterUnlockType.COIN, false))).toBe(3);
    // chưa đến hạn active → 4, BẤT KỂ loại unlock
    expect(characterSelectionRank(mk('freeInactive', CharacterUnlockType.FREE, true, false))).toBe(4);
    expect(characterSelectionRank(mk('premInactive', CharacterUnlockType.PREMIUM, false, false))).toBe(4);
  });

  it('orders Free → Unlocked → Premium → Coin → chưa đến hạn Active', () => {
    const input = [
      mk('coinLocked', CharacterUnlockType.COIN, false),
      mk('notActive', CharacterUnlockType.FREE, true, false),
      mk('premiumLocked', CharacterUnlockType.PREMIUM, false),
      mk('coinOwned', CharacterUnlockType.COIN, true),
      mk('free', CharacterUnlockType.FREE, true),
    ];
    expect(orderCharactersForSelection(input).map((c) => c.id)).toEqual([
      'free',
      'coinOwned',
      'premiumLocked',
      'coinLocked',
      'notActive',
    ]);
  });

  it('is stable within a bucket (preserves input/createdAt order)', () => {
    const input = [
      mk('coin2', CharacterUnlockType.COIN, false),
      mk('coin1', CharacterUnlockType.COIN, false),
    ];
    expect(orderCharactersForSelection(input).map((c) => c.id)).toEqual(['coin2', 'coin1']);
  });

  it('nhóm chưa-đến-hạn-Active: luôn cuối + sắp theo openDate tăng dần (null cuối)', () => {
    const input = [
      { id: 'activeFree', unlockType: CharacterUnlockType.FREE, isUnlocked: true, isActive: true },
      { id: 'late', unlockType: CharacterUnlockType.FREE, isUnlocked: true, isActive: false, openDate: '2026/11/30' },
      { id: 'noDate', unlockType: CharacterUnlockType.PREMIUM, isUnlocked: false, isActive: false, openDate: null },
      { id: 'soon', unlockType: CharacterUnlockType.COIN, isUnlocked: false, isActive: false, openDate: '2026/06/12' },
      { id: 'mid', unlockType: CharacterUnlockType.COIN, isUnlocked: false, isActive: false, openDate: new Date('2026-09-29') },
    ];
    expect(orderCharactersForSelection(input).map((c) => c.id)).toEqual([
      'activeFree', // active luôn trước mọi not-active
      'soon',
      'mid',
      'late',
      'noDate', // openDate null → cuối nhóm
    ]);
  });

  it('does not mutate the input array', () => {
    const input = [
      mk('coin', CharacterUnlockType.COIN, false),
      mk('free', CharacterUnlockType.FREE, true),
    ];
    const before = input.map((c) => c.id);
    orderCharactersForSelection(input);
    expect(input.map((c) => c.id)).toEqual(before);
  });
});
