import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { type FissureLine, fissureLines, isAlongside } from '@axe/domain/rules5e/fissure-lines';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 60;
const cell = (col: number, row: number) => row * COLS + col;
const MIDDLE = cell(30, 24);

function lines(edition: RulesEdition, hex = false): FissureLine[] {
  const ground = openGround(COLS, 50);
  if (hex) ground.grid.type = 1;
  const battle = battleOf([['me', casterOf({ earthquake: 8 }), 2, 24]], { edition, ground });
  const left = { spell: 'earthquake', from: 'me', centre: MIDDLE, level: 8, dc: 15, bonus: 7, plus: 5, turns: 10 };
  battle.standing = [{ ...left, round: 1 }];
  return fissureLines(battle, battle.standing[0], fighterIn(battle, 'me'));
}

const spotOf = (at: number): [number, number] => [at % COLS, Math.floor(at / COLS)];

describe('where a fissure may open', () => {
  it('is ten feet wide all the way and runs from one edge of the area to another', () => {
    const found = lines('5.2.1');
    const down = found.find(({ id }) => id === 'c30')!;
    expect([down.runs, found.find(({ id }) => id === 'r24')!.runs]).toEqual(['ns', 'ew']);
    expect(new Set(down.cells.map((at) => at % COLS))).toEqual(new Set([30, 31]));
    const rows = down.cells.map((at) => Math.floor(at / COLS));
    expect([rows[0], rows[rows.length - 1]]).toEqual([Math.min(...rows), Math.max(...rows)]);
    expect(rows[rows.length - 1] - rows[0]).toBeGreaterThanOrEqual(38);
    const slants = found.filter(({ runs, cells }) => runs === 'nwse' && cells.includes(MIDDLE));
    expect(slants).toHaveLength(3);
    for (const { cells } of slants) {
      const offs = new Set(cells.map((at) => spotOf(at)[0] - spotOf(at)[1]));
      expect(offs.size).toBe(3);
      expect(Math.max(...offs) - Math.min(...offs)).toBe(2);
    }
    const up = found.find(({ runs, cells }) => runs === 'nesw' && cells.includes(MIDDLE))!;
    expect(new Set(up.cells.map((at) => spotOf(at)[0] + spotOf(at)[1])).size).toBe(3);
  });

  it('is told of from one of its ends on to the other, and is as wide along each slant however near the edge', () => {
    for (const { runs, cells } of lines('5.2.1').filter(({ runs }) => runs.length === 4)) {
      const way = runs === 'nwse' ? 1 : -1;
      const alongs = cells.map((at) => spotOf(at)[0] + way * spotOf(at)[1]);
      const steps = alongs.slice(1).map((along, nth) => along - alongs[nth]);
      expect(steps.every((step) => step >= 0) || steps.every((step) => step <= 0)).toBe(true);
      expect(new Set(cells.map((at) => spotOf(at)[0] - way * spotOf(at)[1])).size).toBe(3);
    }
  });

  it('runs to the opposite side by the older rules, along no slant', () => {
    expect(new Set(lines('5.1').map(({ runs }) => runs))).toEqual(new Set(['ns', 'ew']));
  });

  it('runs under no structure by the newer rules, but where the quake is over at once', () => {
    const under = (when?: 'once'): boolean => {
      const maker = casterOf({ earthquake: 8, 'wall-of-stone': 5 });
      const battle = battleOf([['me', maker, 25, 24]], { ground: openGround(COLS, 50) });
      const me = fighterIn(battle, 'me');
      const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'wall-of-stone')!;
      perform(battle, me, use, { wall: { points: [cell(28, 20), cell(33, 20)] } }, rolls());
      const quake = battle.spellOf('earthquake')!;
      const { spellOf } = battle;
      const once = { ...quake, quakes: { ...quake.quakes!, when: 'once' as const } };
      battle.spellOf = (id) => (id === 'earthquake' && when ? once : spellOf(id));
      const left = { spell: 'earthquake', from: 'me', centre: MIDDLE, level: 8, dc: 15, bonus: 7, plus: 5, turns: 10 };
      return fissureLines(battle, { ...left, round: 1 }, me).some(({ cells }) => cells.includes(cell(30, 20)));
    };
    expect([under(), under('once')]).toEqual([false, true]);
  });

  it('has a name of its own for each line, on hexes alike', () => {
    for (const hex of [false, true]) {
      const found = lines('5.2.1', hex);
      expect(new Set(found.map(({ id }) => id)).size).toBe(found.length);
      expect(new Set(found.map(({ runs }) => runs)).size).toBe(4);
      expect(found.every(({ cells }) => cells.length > 1 && new Set(cells).size === cells.length)).toBe(true);
    }
  });

  it('is alongside another where the two run the same way over some of the same ground alone', () => {
    const found = lines('5.2.1');
    const of = (id: string) => found.find((one) => one.id === id)!;
    expect([isAlongside(of('c30'), of('c31')), isAlongside(of('c30'), of('c32'))]).toEqual([true, false]);
    expect(isAlongside(of('c30'), of('r24'))).toBe(false);
  });

  it('is nowhere where nothing is left lying there', () => {
    const battle = battleOf([['me', casterOf({ earthquake: 8 }), 2, 24]], { ground: openGround(COLS, 50) });
    battle.ground.cells[cell(30, 20)] = GROUND.solid;
    const left = { spell: 'earthquake', from: 'me', level: 8, dc: 15, bonus: 7, plus: 5, turns: 10, round: 1 };
    expect(fissureLines(battle, left, fighterIn(battle, 'me'))).toEqual([]);
  });
});
