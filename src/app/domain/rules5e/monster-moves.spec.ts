import { treesOfTable } from '@axe/domain/adventure/table-ground';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { type BattleGround, feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;

type Placed = Parameters<typeof battleOf>[0][number];

const monster = (edition: RulesEdition, id: string) => rulesShelf(edition).monster(id);
const saves = (beats: readonly Beat[] | null) =>
  (beats ?? []).flatMap((beat) => (beat.is === 'save' ? [[beat.who, beat.dc, beat.made]] : []));

function sea(deep = 60): BattleGround {
  const ground = openGround(COLS, 20);
  return { ...ground, waters: new Map([...ground.cells.keys()].map((cell) => [cell, deep])) };
}

function fight(edition: RulesEdition, id: string, more: Placed[], ground: BattleGround = openGround(COLS, 20)): Battle {
  return battleOf([['me', monster(edition, id), 4, 5], ...more], { edition, ground });
}

describe('a dash through the water', () => {
  it('goes as far as one swims with an action, or half as far with a bonus action, and no blow is struck at it', () => {
    for (const [id, key, feet] of [
      ['seahorse', 'action/deed/Bubble Dash', 20],
      ['giant-seahorse', 'bonus/deed/Bubble Dash', 20],
    ] as const) {
      const battle = fight('5.2.1', id, [['foe', dummy(), 3, 5]], sea());
      const me = fighterIn(battle, 'me');
      const cells = cellsToPutAt(battle, me, key);
      const east = Math.max(
        ...cells.filter((cell) => cell >= at(0, 5) && cell < at(0, 6)).map((cell) => cell - at(4, 5))
      );
      expect([id, east * 5]).toEqual([id, feet]);
      const beats = doByHand(battle, me, { key, at: at(8, 5) }, rolls());
      expect(me.at).toBe(at(8, 5));
      expect((beats ?? []).some((beat) => beat.is === 'attack')).toBe(false);
    }
  });

  it('is nothing for one that is not under water', () => {
    const battle = fight('5.2.1', 'giant-seahorse', [['foe', dummy(), 3, 5]], sea(5));
    expect(cellsToPutAt(battle, fighterIn(battle, 'me'), 'bonus/deed/Bubble Dash')).toEqual([]);
  });
});

describe('a creature dropped from the air', () => {
  const KEY = 'bonus/deed/Swoop';
  const carry = (isHeld: boolean): Battle => {
    const battle = fight('5.2.1', 'roc', [['foe', dummy({ hp: 100 }), 3, 5]]);
    const foe = fighterIn(battle, 'foe');
    if (isHeld) bring(battle, foe, { is: 'grappled', escape: 19 }, { name: 'Talons', by: 'me' });
    return battle;
  };

  it('falls from as high as what is left of the flight takes the roc up, and is held no more', () => {
    const battle = carry(true);
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    const beats = doByHand(battle, me, { key: KEY, at: me.at }, rolls());
    expect(beats).toContainEqual({ is: 'rise', who: 'me', up: 60 });
    expect(beats).toContainEqual({ is: 'fall', who: 'foe', feet: 60 });
    expect([hasCondition(foe, 'grappled'), hasCondition(foe, 'prone'), foe.up, me.up]).toEqual([
      false,
      true,
      undefined,
      60,
    ]);
    expect(foe.hp).toBe(100 - 6 * 4);
  });

  it('is let fall by one left to itself, and by none that holds nobody', () => {
    const battle = carry(true);
    const me = fighterIn(battle, 'me');
    me.spent.action = true;
    expect(takeStep(battle, me, rolls())).toContainEqual(expect.objectContaining({ is: 'fall', who: 'foe' }));
    const empty = carry(false);
    expect(cellsToPutAt(empty, fighterIn(empty, 'me'), KEY)).toEqual([]);
  });
});

describe('going from tree to tree', () => {
  const wood = (...trees: number[]): BattleGround => ({
    ...openGround(COLS, 20),
    trees: trees.map((cell) => ({ at: cell, span: 1 })),
  });
  const TREES = [at(5, 5), at(15, 5), at(19, 19)];

  it('takes a dryad from beside one to beside another within sixty feet of that', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, 'dryad', [['foe', dummy(), 17, 5]], wood(...TREES));
      const me = fighterIn(battle, 'me');
      const cells = cellsToPutAt(battle, me, 'bonus/deed/Tree Stride');
      const near = (tree: number) =>
        cells.some((cell) => feetBetween(battle.ground.grid, { at: cell, span: 1 }, { at: tree, span: 1 }) <= 5);
      expect([near(TREES[1]), near(TREES[2])]).toEqual([true, false]);
      expect(
        cells.every((cell) =>
          TREES.some((tree) => feetBetween(battle.ground.grid, { at: cell, span: 1 }, { at: tree, span: 1 }) <= 5)
        )
      ).toBe(true);
    }
  });

  it('takes ten feet of moving once a turn by the older rules, and the bonus action by the newer', () => {
    const go = (edition: RulesEdition) => {
      const battle = fight(edition, 'dryad', [['foe', dummy(), 17, 5]], wood(...TREES));
      const me = fighterIn(battle, 'me');
      doByHand(battle, me, { key: 'bonus/deed/Tree Stride', at: at(16, 5) }, rolls());
      const again = handUsesOf(battle, me).some(({ key, isReady }) => key === 'bonus/deed/Tree Stride' && isReady);
      return [me.at, me.spent.feet, me.spent.bonus === true, again];
    };
    expect(go('5.1')).toEqual([at(16, 5), 10, false, false]);
    expect(go('5.2.1')).toEqual([at(16, 5), 0, true, false]);
  });

  it('is nothing by the older rules with fewer than ten feet of moving left', () => {
    const cellsAfter = (feet: number): number => {
      const battle = fight('5.1', 'dryad', [['foe', dummy(), 17, 5]], wood(...TREES));
      const me = fighterIn(battle, 'me');
      me.spent.feet = feet;
      return cellsToPutAt(battle, me, 'bonus/deed/Tree Stride').length;
    };
    expect(cellsAfter(20)).toBeGreaterThan(0);
    expect(cellsAfter(25)).toBe(0);
  });

  it('is nothing with no tree beside one', () => {
    const battle = fight('5.2.1', 'dryad', [['foe', dummy(), 17, 5]], wood(TREES[1]));
    expect(cellsToPutAt(battle, fighterIn(battle, 'me'), 'bonus/deed/Tree Stride')).toEqual([]);
  });

  it('knows the large living trees of a table by what they are drawn as', () => {
    const grid = cellGridOf(COLS, 20, 50, 0);
    const block = (model: string, size: number, x: number): Terrain => {
      const made = Terrain.create('x', size, size, 3, '', '');
      made.modelIdentifier = model;
      made.location.x = x;
      made.location.y = 50;
      return made;
    };
    const table = [
      block('tree_oak', 1, 100),
      block('tree_dead', 1, 200),
      block('rock_slab', 2, 300),
      block('grove_quad', 2, 400),
    ];
    const bars = GROUND.solid | GROUND.opaque;
    const [oak] = table;
    expect(treesOfTable(grid, table)).toEqual([
      { at: at(2, 1), span: 1, id: oak.identifier, cells: [at(2, 1)], bars },
      { at: at(8, 1), span: 2 },
    ]);
  });
});

describe('a unicorn gone elsewhere', () => {
  it('takes up to three of its side beside it to wherever it likes on the board, once a day', () => {
    const battle = fight('5.1', 'unicorn', [
      ['friend', dummy(), 3, 5],
      ['friend2', dummy(), 3, 6],
      ['friend3', dummy(), 3, 4],
      ['friend4', dummy(), 4, 4],
      ['foe', dummy(), 10, 5],
    ]);
    const me = fighterIn(battle, 'me');
    const beats = doByHand(battle, me, { key: 'action/deed/Teleport', at: at(17, 17) }, rolls());
    const gone = (beats ?? []).flatMap((beat) => (beat.is === 'walk' ? [beat.who] : []));
    expect([me.at, gone]).toEqual([at(17, 17), ['me', 'friend', 'friend2', 'friend3']]);
    expect(feetBetween(battle.ground.grid, me, fighterIn(battle, 'friend3'))).toBe(5);
    expect(me.used.Teleport).toBe(1);
  });

  it('is how one left to itself leaves once it is hurt badly', () => {
    const battle = fight('5.1', 'unicorn', [['foe', dummy({ hp: 500 }), 6, 5]]);
    const me = fighterIn(battle, 'me');
    me.hp = 5;
    me.used = { 'Healing Touch': 3 };
    takeStep(battle, me, rolls());
    expect(feetBetween(battle.ground.grid, me, fighterIn(battle, 'foe'))).toBeGreaterThan(40);
  });
});

describe('a charge over others', () => {
  const KEY = 'bonus/deed/Trampling Charge';
  const charge = (more: Placed[], own: Placed[] = []) => fight('5.2.1', 'centaur-trooper', [...more, ...own]);

  it('asks each of those whose spaces it goes through a save once, and none of the larger', () => {
    const battle = charge([
      ['foe', dummy({ hp: 100 }), 7, 5],
      ['foe2', dummy({ hp: 100 }), 9, 6],
      ['foe3', dummy(), 6, 9],
    ]);
    const me = fighterIn(battle, 'me');
    const beats = doByHand(battle, me, { key: KEY, at: at(10, 5) }, rolls());
    expect(me.at).toBe(at(10, 5));
    expect(saves(beats)).toEqual([
      ['foe', 14, false],
      ['foe2', 14, false],
    ]);
    expect(hasCondition(fighterIn(battle, 'foe'), 'prone')).toBe(true);
    expect(fighterIn(battle, 'foe').hp).toBeLessThan(100);
    expect((beats ?? []).some((beat) => beat.is === 'attack')).toBe(false);
    const blocked = charge([['foe', dummy({ size: 'large' }), 7, 5]]);
    const one = fighterIn(blocked, 'me');
    expect(saves(doByHand(blocked, one, { key: KEY, at: at(11, 5) }, rolls()))).toEqual([]);
  });

  it('is what one left to itself does over as many of its enemies as it can', () => {
    const battle = charge([
      ['foe', dummy({ hp: 100 }), 7, 5],
      ['foe2', dummy({ hp: 100 }), 8, 5],
    ]);
    const me = fighterIn(battle, 'me');
    me.spent.action = true;
    expect(saves(takeStep(battle, me, rolls())).map(([who]) => who)).toEqual(['foe', 'foe2']);
  });
});
