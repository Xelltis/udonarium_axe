import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { WallForm } from '@axe/domain/rules5e/rules-data';
import { closesOver, goesRound, insideOfRound } from '@axe/domain/rules5e/wall-forms';
import { ringAround } from '@axe/domain/rules5e/walls';

const FORMS: readonly WallForm[] = ['straight', 'path', 'panels', 'ring', 'dome', 'globe'];

describe('the forms of the walls of spells', () => {
  it('go round a middle or from end to end, and close over it or not', () => {
    expect(FORMS.filter(goesRound)).toEqual(['ring', 'dome', 'globe']);
    expect(FORMS.filter(closesOver)).toEqual(['dome', 'globe']);
    expect([goesRound(undefined), closesOver(undefined)]).toEqual([false, false]);
  });

  it('hold inside of them what is nearer the middle than they run, however far out that is', () => {
    const { grid } = openGround(20, 20);
    for (const [radius, held] of [
      [1, 1],
      [2, 9],
      [3, 21],
    ] as const) {
      const isIn = insideOfRound(grid, { cells: ringAround(grid, 10 * 20 + 10, radius) });
      const inside = Array.from({ length: 400 }, (_, cell) => cell).filter(isIn);
      expect([radius, inside.length, inside.includes(210)]).toEqual([radius, held, true]);
    }
  });
});
