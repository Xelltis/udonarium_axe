import type { Battle } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Spell, WallForm } from '@axe/domain/rules5e/rules-data';
import { laidEitherWay } from '@axe/domain/rules5e/wall-runs';
import { layWall, sideOf, type WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 40;
const cell = (col: number, row: number) => row * COLS + col;

/** Somebody at the left edge of a board forty cells wide. */
function alone(): Battle {
  return battleOf([['a', dummy(), 2, 5]], { ground: openGround(COLS, 12) });
}

/** A spell as cast the way that raises a wall of a form. */
function spellOf(id: string, form: WallForm): Spell {
  const known = rulesShelf('5.2.1').spellOf(id)!;
  return { ...known, wall: known.ways?.find(({ wall }) => wall?.form === form)?.wall ?? known.wall };
}

describe('laying a wall from whichever end it may be begun at', () => {
  it('begins at the near end one that has only to begin in range', () => {
    const battle = alone();
    const a = fighterIn(battle, 'a');
    const wind = spellOf('wind-wall', 'path');
    const points = [cell(28, 5), cell(24, 7), cell(20, 5)];
    expect(layWall(battle, a, wind, { points }).fault).toBe('far');
    expect(laidEitherWay(battle, a, wind, { points })?.laid).toEqual({ points: [...points].reverse() });
  });

  it('burns on the same side of it begun at the end that is seen', () => {
    const battle = alone();
    const a = fighterIn(battle, 'a');
    for (const row of [2, 3, 4]) battle.ground.cells[cell(4, row)] = GROUND.solid | GROUND.opaque;
    const fire = spellOf('wall-of-fire', 'straight');
    const asked: WallLaid = { points: [cell(12, 0), cell(12, 6)], side: 'left' };
    const lay = layWall(battle, a, fire, asked);
    expect(lay.fault).toBe('unseen');
    const found = laidEitherWay(battle, a, fire, asked)!;
    expect(found.laid).toEqual({ points: [...asked.points].reverse(), side: 'right' });
    const burnt = (cells: number[], laid: WallLaid) =>
      sideOf(battle, a, fire.wall!, { ...found.lay, cells }, laid)!.sort((x, y) => x - y);
    expect(burnt(found.lay.cells, found.laid)).toEqual(burnt([...found.lay.cells].reverse(), asked));
  });

  it('leaves one as it is told where it may be, and lays none all of which is too far', () => {
    const battle = alone();
    const a = fighterIn(battle, 'a');
    const wind = spellOf('wind-wall', 'path');
    const near: WallLaid = { points: [cell(20, 5), cell(28, 5)] };
    expect(laidEitherWay(battle, a, wind, near)?.laid).toBe(near);
    expect(laidEitherWay(battle, a, wind, { points: [cell(36, 5), cell(30, 5)] })).toBeUndefined();
  });
});
