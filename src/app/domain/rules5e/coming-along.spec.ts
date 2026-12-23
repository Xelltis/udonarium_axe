import type { Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { heightAlong, placeBeside } from '@axe/domain/rules5e/coming-along';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row = 5): number => row * COLS + col;

/** One that is borne along, and who bears it, each so many feet up. */
function pair(up = 0, byUp = 0) {
  const battle = battleOf([
    ['by', dummy(), 5, 5],
    ['one', dummy(), 6, 5],
  ]);
  const [by, one] = [fighterIn(battle, 'by'), fighterIn(battle, 'one')];
  by.up = byUp || undefined;
  one.up = up || undefined;
  return { battle, by, one };
}

describe('how high up one borne along is', () => {
  it.each([
    [0, 10, 10, 10],
    [5, 20, 10, 15],
    [15, 10, -10, 5],
    [0, 0, 0, 0],
    [5, 0, -5, 0],
    [10, 0, -5, 0],
  ])('is lifted from %i feet up, by one now at %i that rose by %i, to %i', (up, byUp, rose, comes) => {
    expect(heightAlong({ up } as Fighter, byUp, rose)).toBe(comes);
  });
});

describe('the place one borne along comes to', () => {
  it('is beside who bears it, as high up as it is taken', () => {
    const { battle, by, one } = pair(0, 20);
    by.at = cell(8);
    expect(placeBeside(battle, one, by, 5, 20)).toEqual({ at: cell(7), up: 20 });
  });

  it('is where it is already, as long as that is in reach', () => {
    const { battle, by, one } = pair();
    expect(placeBeside(battle, one, by, 5, 0)?.at).toBe(one.at);
  });

  it('is not in a wall, nor where somebody level with it is', () => {
    const { battle, by, one } = pair();
    by.at = cell(9);
    for (const col of [8, 9, 10]) battle.ground.cells[cell(col, 4)] = GROUND.solid | GROUND.opaque;
    battle.fighters.push({ ...one, id: 'x', at: cell(8) });
    const place = placeBeside(battle, one, by, 5, 0);
    expect([cell(8, 6), cell(9, 6)]).toContain(place?.at);
  });

  it('is nowhere for one with no room beside who bears it', () => {
    const { battle, by, one } = pair();
    battle.ground = openGround(COLS, 20);
    battle.ground.cells.fill(GROUND.solid | GROUND.opaque);
    by.at = cell(12);
    battle.ground.cells[by.at] = 0;
    expect(placeBeside(battle, one, by, 5, 0)).toBeUndefined();
  });
});
