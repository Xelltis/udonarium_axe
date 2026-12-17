import type { ShownDie } from '@axe/core/event/rolls-shown';
import { rollSum } from '@axe/features/dungeon-run/roll-show/roll-sum';

describe('how a roll came to what it did', () => {
  const faces = (...list: number[]): ShownDie[] => list.map((face) => ({ sides: 6, face }));

  it('adds up the dice that count, and what is added to them', () => {
    expect(rollSum({ dice: faces(5), plus: 3, total: 8 })).toBe('5 + 3 = 8');
    expect(rollSum({ dice: faces(5, 2), plus: -1, total: 6 })).toBe('5 + 2 − 1 = 6');
    expect(rollSum({ dice: faces(5, 2), plus: 0, total: 7 })).toBe('5 + 2 = 7');
    const dice: ShownDie[] = [
      { sides: 20, face: 14 },
      { sides: 20, face: 3, as: 'idle' },
    ];
    expect(rollSum({ dice, plus: 5, total: 19 })).toBe('14 + 5 = 19');
    expect(rollSum({ dice: [dice[0], { sides: 4, face: 2, as: 'less' }], plus: 0, total: 12 })).toBe('14 − 2 = 12');
  });

  it('is not told where what it came to says it all, and no longer than can be read', () => {
    expect(rollSum({ dice: faces(5), plus: 0, total: 5 })).toBe('');
    const eight = faces(1, 2, 3, 4, 5, 6, 1, 2);
    expect(rollSum({ dice: eight, plus: 0, total: 24 })).toBe('');
    expect(rollSum({ dice: eight, plus: 4, total: 28 })).toBe('24 + 4 = 28');
  });
});
