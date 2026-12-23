import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround, reachOf } from '@axe/domain/rules5e/battle-ground';
import type { CreatureAction, Spell, WallForm } from '@axe/domain/rules5e/rules-data';
import { bestCut, bestDome, bestShelter } from '@axe/domain/rules5e/wall-cuts';
import type { WallAim, WallReckoning } from '@axe/domain/rules5e/wall-runs';
import { cellsApart, layWall } from '@axe/domain/rules5e/walls';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 24;
const ROWS = 16;

/** A spell as cast the way that raises a wall of a form. */
function spellOf(id: string, form: WallForm): Spell {
  const spell = rulesShelf('5.2.1').spellOf(id)!;
  const way = spell.ways?.find(({ wall }) => wall?.form === form);
  return way?.wall ? { ...spell, wall: way.wall } : spell;
}

/** Ground open in some rows alone, so many of them. */
function hall(wide: number): BattleGround {
  const ground = openGround(COLS, ROWS);
  for (let at = 0; at < COLS * ROWS; at++) {
    const row = Math.floor(at / COLS);
    if (row < 6 || row >= 6 + wide) ground.cells[at] = GROUND.solid;
  }
  return ground;
}

type Placed = readonly [id: string, col: number, row: number];

function fight(placed: readonly Placed[], ground = openGround(COLS, ROWS)): Battle {
  return battleOf(
    placed.map(([id, col, row]) => [id, dummy({ hp: 40 }), col, row] as const),
    { ground }
  );
}

/** What a caster reckons with, every foe worth ten and nothing coming of being cut. */
function reckoningOf(battle: Battle, over: Partial<WallReckoning> = {}): WallReckoning {
  return {
    foes: battle.fighters.filter(({ side }) => side === 'foes'),
    weightOf: () => 10,
    caught: () => 0,
    later: () => 0,
    blinded: () => 0,
    breaksIn: () => Infinity,
    ...over,
  };
}

/** Where everybody stands once a wall is laid as it was aimed, and whether somebody could still walk to a place. */
function after(battle: Battle, spell: Spell, aim: WallAim) {
  const lay = layWall(battle, fighterIn(battle, 'a'), spell, aim.laid);
  const at = (id: string) => lay.pushed.get(id) ?? fighterIn(battle, id).at;
  const cells = battle.ground.cells.slice();
  for (const one of lay.cells) cells[one] |= GROUND.solid;
  const mayGo = (from: string, to: string) =>
    reachOf({ ...battle.ground, cells }, { at: at(from), span: 1 }, Infinity).feet[at(to)] < Infinity;
  return { lay, at, mayGo };
}

describe('the walls that part a side from its foes', () => {
  it.each([3, 4, 5])('closes a hall %i cells wide from wall to wall, panels being two cells long', (wide) => {
    const battle = fight(
      [
        ['a', 2, 7],
        ['foe-x', 14, 7],
      ],
      hall(wide)
    );
    const spell = spellOf('wall-of-force', 'panels');
    const aim = bestCut(battle, fighterIn(battle, 'a'), spell, reckoningOf(battle))!;
    const { lay, mayGo } = after(battle, spell, aim);
    expect([lay.fault, mayGo('foe-x', 'a')]).toEqual([undefined, false]);
  });

  it('would sooner leave the lesser of two foes to be fought than shut both of them out', () => {
    const battle = fight(
      [
        ['a', 2, 7],
        ['foe-x', 14, 7],
        ['foe-y', 9, 7],
      ],
      hall(4)
    );
    const spell = spellOf('wall-of-force', 'panels');
    const by = reckoningOf(battle, { weightOf: ({ id }) => (id === 'foe-x' ? 20 : 10) });
    const { mayGo } = after(battle, spell, bestCut(battle, fighterIn(battle, 'a'), spell, by)!);
    expect([mayGo('foe-x', 'a'), mayGo('foe-y', 'a')]).toEqual([false, true]);
  });

  it('pushes those it cuts to the side they belong on', () => {
    const battle = fight(
      [
        ['a', 2, 7],
        ['b', 8, 7],
        ['foe-x', 9, 7],
        ['foe-y', 6, 9],
      ],
      hall(4)
    );
    const spell = spellOf('wall-of-force', 'panels');
    const { mayGo, lay } = after(battle, spell, bestCut(battle, fighterIn(battle, 'a'), spell, reckoningOf(battle))!);
    expect(lay.pushed.size).toBeGreaterThan(0);
    expect([mayGo('b', 'a'), mayGo('foe-x', 'a')]).toEqual([true, false]);
  });

  it('is worth no more than the turns it takes to break through', () => {
    const battle = fight(
      [
        ['a', 2, 7],
        ['foe-x', 14, 7],
      ],
      hall(4)
    );
    const spell = spellOf('wall-of-stone', 'panels');
    const worth = (turns: number) =>
      bestCut(battle, fighterIn(battle, 'a'), spell, reckoningOf(battle, { breaksIn: () => turns }))?.worth ?? 0;
    expect(worth(1.5)).toBeCloseTo(worth(Infinity) / 2);
    expect(worth(0)).toBe(0);
  });

  it('comes to nothing where nobody is held up by it', () => {
    const battle = fight([['a', 2, 7]], hall(4));
    expect(bestCut(battle, fighterIn(battle, 'a'), spellOf('wall-of-force', 'panels'), reckoningOf(battle))).toBe(
      undefined
    );
  });

  it('holds up nobody who flies over it', () => {
    const battle = fight(
      [
        ['a', 2, 7],
        ['foe-x', 14, 7],
      ],
      hall(4)
    );
    const foe = fighterIn(battle, 'foe-x');
    foe.creature = { ...foe.creature, speed: { walk: 30, fly: 30 } };
    expect(bestCut(battle, fighterIn(battle, 'a'), spellOf('wall-of-force', 'panels'), reckoningOf(battle))).toBe(
      undefined
    );
  });

  it('is worth less against one that still shoots at somebody in sight', () => {
    const worth = (friend: readonly [number, number]) => {
      const ground = hall(4);
      ground.cells[3 * COLS + 23] = 0;
      const battle = fight(
        [
          ['a', 9, 7],
          ['b', ...friend],
          ['foe-x', 14, 7],
        ],
        ground
      );
      const foe = fighterIn(battle, 'foe-x');
      const [club] = foe.creature.actions ?? [];
      foe.creature = {
        ...foe.creature,
        actions: [{ ...club, name: 'Longbow', to: 'ranged', range: [150, 600] } as CreatureAction],
      };
      const by = reckoningOf(battle);
      return bestCut(battle, fighterIn(battle, 'a'), spellOf('wall-of-force', 'panels'), by)?.worth ?? 0;
    };
    expect(worth([23, 3])).toBeLessThan(worth([8, 7]) * 0.7);
  });

  it('pushes each of two it cuts to a place of its own', () => {
    const battle = fight(
      [
        ['a', 8, 7],
        ['foe-x', 9, 6],
        ['foe-y', 9, 7],
        ['foe-z', 10, 6],
      ],
      hall(4)
    );
    const spell = spellOf('wall-of-force', 'panels');
    const aim = bestCut(battle, fighterIn(battle, 'a'), spell, reckoningOf(battle))!;
    const { lay, at, mayGo } = after(battle, spell, aim);
    expect([lay.pushed.size, lay.pushed.has('a')]).toEqual([2, false]);
    expect([...lay.pushed.keys()].some((id) => mayGo(id, 'a'))).toBe(false);
    expect(new Set(['foe-x', 'foe-y', 'foe-z'].map(at)).size).toBe(3);
  });

  it('is worth more of light that blinds those near it', () => {
    const battle = fight([
      ['a', 6, 7],
      ['b', 8, 7],
      ['foe-x', 16, 7],
    ]);
    const worth = (look: typeof bestCut, form: WallForm, blind: number) => {
      const by = reckoningOf(battle, { blinded: () => blind });
      return look(battle, fighterIn(battle, 'a'), spellOf('prismatic-wall', form), by)!.worth;
    };
    expect(worth(bestCut, 'straight', 4)).toBeGreaterThan(worth(bestCut, 'straight', 0));
    expect(worth(bestShelter, 'globe', 4)).toBeGreaterThan(worth(bestShelter, 'globe', 0));
  });
});

describe('the walls that close over somebody', () => {
  const near = (one: Fighter, middle: number, battle: Battle) =>
    Math.round(cellsApart(battle.ground.grid, middle, one.at));

  it('closes over the foes worth the most, with none of its own side', () => {
    const battle = fight([
      ['a', 2, 7],
      ['b', 13, 7],
      ['foe-x', 14, 7],
      ['foe-y', 20, 3],
    ]);
    const spell = spellOf('wall-of-force', 'dome');
    const by = reckoningOf(battle, { weightOf: ({ id }) => (id === 'foe-x' ? 30 : 10) });
    const aim = bestDome(battle, fighterIn(battle, 'a'), spell, by)!;
    const { lay, at } = after(battle, spell, aim);
    const isIn = (id: string) => near({ ...fighterIn(battle, id), at: at(id) }, aim.laid.points[0], battle) < 2;
    expect(lay.fault).toBeUndefined();
    expect(['foe-x', 'foe-y', 'a', 'b'].map(isIn)).toEqual([true, false, false, false]);
  });

  it('leaves one of its own side out who stands between the foes it closes over', () => {
    const battle = fight([
      ['a', 2, 7],
      ['foe-x', 13, 7],
      ['b', 14, 7],
      ['foe-y', 15, 7],
    ]);
    const spell = spellOf('wall-of-force', 'dome');
    const aim = bestDome(battle, fighterIn(battle, 'a'), spell, reckoningOf(battle))!;
    const { at } = after(battle, spell, aim);
    const isIn = (id: string) => near({ ...fighterIn(battle, id), at: at(id) }, aim.laid.points[0], battle) < 2;
    expect(['foe-x', 'foe-y', 'b'].map(isIn)).toEqual([true, true, false]);
  });

  it('counts what it shuts in for as long as it holds', () => {
    const battle = fight([
      ['a', 2, 7],
      ['foe-x', 14, 7],
    ]);
    const worth = (turns: number) =>
      bestDome(
        battle,
        fighterIn(battle, 'a'),
        spellOf('wall-of-force', 'dome'),
        reckoningOf(battle, { breaksIn: () => turns })
      )?.worth ?? 0;
    expect(worth(1)).toBeCloseTo(worth(Infinity) / 3);
    expect(worth(0)).toBe(0);
  });

  it('shelters all of its own side in a globe of layers that leaves its foes outside', () => {
    const battle = fight([
      ['a', 6, 7],
      ['b', 8, 7],
      ['foe-x', 16, 7],
    ]);
    const spell = spellOf('prismatic-wall', 'globe');
    const aim = bestShelter(battle, fighterIn(battle, 'a'), spell, reckoningOf(battle))!;
    const [middle] = aim.laid.points;
    const { radius = 0 } = spell.wall!;
    const isIn = (id: string) => near(fighterIn(battle, id), middle, battle) < radius / 5;
    expect(['a', 'b', 'foe-x'].map(isIn)).toEqual([true, true, false]);
  });
});
