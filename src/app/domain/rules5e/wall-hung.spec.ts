import { floorUnder, letFall } from '@axe/domain/rules5e/aloft';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  GROUND,
  hasLine,
  hasRoom,
  hasSight,
  isLevelWith,
  isUnshut,
  openGround,
  spaceAt,
} from '@axe/domain/rules5e/battle-ground';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { brinksOver, cellsDown, goDown, goDownAfter, waysDown } from '@axe/domain/rules5e/descending';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { heightsOf } from '@axe/domain/rules5e/levitating';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';
import { isOffFloor } from '@axe/domain/rules5e/snares';
import { unmadeAt } from '@axe/domain/rules5e/unmaking';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { wallStartsOf } from '@axe/domain/rules5e/wall-hand';
import { layWall, type WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 24;
const at = (col: number, row: number): number => row * COLS + col;
const HARDY = { hp: 200 };

type Other = readonly [id: string, creature: Creature, col: number, row: number, up?: number];

/** A caster at the left, and others about it, some of them held up in the air. */
function met(others: readonly Other[] = [], ground: BattleGround = openGround(COLS, COLS)) {
  const battle = battleOf(
    [
      ['a', casterOf({ 'wall-of-force': 5 }, HARDY), 4, 10],
      ...others.map(([id, creature, col, row]) => [id, creature, col, row] as const),
    ],
    { edition: '5.2.1', ground }
  );
  battle.turn = 'a';
  for (const [id, , , , up] of others) if (up) liftUp(fighterIn(battle, id), up);
  return { battle, caster: fighterIn(battle, 'a') };
}

/** Has something hold one up so many feet off the ground. */
function liftUp(one: Fighter, up: number): void {
  one.up = up;
  one.effects.push({ name: 'levitate', from: 'b', holdsUp: true });
}

/** Has nothing hold one up any more, and tells of what comes of that. */
function letGoOf(battle: Battle, id: string, draw = rolls()): Beat[] {
  fighterIn(battle, id).effects = [];
  return letFall(battle, draw);
}

function wayOf(battle: Battle, way: 'panels' | 'dome' | 'globe'): Spell {
  const spell = battle.spellOf('wall-of-force')!;
  return { ...spell, wall: spell.ways!.find(({ id }) => id === way)!.wall };
}

function cast(battle: Battle, way: 'panels' | 'dome' | 'globe', wall: WallLaid): Beat[] {
  const caster = fighterIn(battle, 'a');
  const use = handUsesOf(battle, caster).find((one) => one.name === 'wall-of-force' && one.way === way)!;
  return doByHand(battle, caster, { key: use.key, wall }, rolls())!;
}

/** Twenty feet of panels across the way east, or twenty feet of a floor ten feet wide going east. */
const ACROSS: WallLaid = { points: [at(10, 8), at(10, 11)] };
const FLOOR: WallLaid = { points: [at(10, 9), at(13, 9)], flat: true };

describe('panels of force hung up off the ground', () => {
  it('go as high as their caster likes, by steps of five feet, in range and under the ceiling', () => {
    const { battle, caster } = met();
    const panels = wayOf(battle, 'panels');
    const lay = (up: number): ReturnType<typeof layWall> => layWall(battle, caster, panels, { ...ACROSS, up });
    expect(lay(0).aloft).toBeUndefined();
    expect(lay(13).aloft).toEqual({ up: 10, high: 10 });
    expect([lay(120).fault, lay(125).fault]).toEqual([undefined, 'far']);
    battle.ground = { ...battle.ground, ceiling: { high: 30, cells: { get: (cell) => cell % COLS === 10 } } };
    expect([lay(20).fault, lay(25).fault]).toEqual([undefined, 'ground']);
    const flat = layWall(battle, caster, panels, { ...FLOOR, up: 30 });
    expect([flat.fault, flat.aloft]).toEqual([undefined, { up: 30, high: 0 }]);
    expect(layWall(battle, caster, panels, { ...FLOOR, up: 35 }).fault).toBe('ground');
  });

  it('are seen to from where they hang, over the head of a wall that hides the ground there', () => {
    const ground = openGround(COLS, COLS);
    const { battle, caster } = met([], ground);
    const panels = wayOf(battle, 'panels');
    cast(battle, 'panels', { points: [at(8, 6), at(8, 13)] });
    expect(layWall(battle, caster, panels, ACROSS).fault).toBe('unseen');
    expect(layWall(battle, caster, panels, { ...ACROSS, up: 40 }).fault).toBeUndefined();
  });

  it('are begun about somebody up there only for a globe that is told of no height of its own', () => {
    const { battle, caster } = met([['foe', dummy(HARDY), 12, 10, 40]]);
    cast(battle, 'panels', { points: [at(8, 6), at(8, 13)] });
    const starts = (up?: number) => wallStartsOf(battle, caster, wayOf(battle, 'globe'), { up }).includes(at(12, 10));
    expect([starts(), starts(5), starts(40)]).toEqual([true, false, true]);
  });

  it('stand over and under what else is raised there, and not where that is as high up', () => {
    const { battle, caster } = met();
    const panels = wayOf(battle, 'panels');
    cast(battle, 'panels', { ...ACROSS, up: 10 });
    const lay = (up: number, wall = ACROSS): string | undefined =>
      layWall(battle, caster, panels, { ...wall, up }).fault;
    expect([0, 5, 10, 15, 20].map((up) => lay(up))).toEqual([undefined, 'ground', 'ground', 'ground', undefined]);
    expect([5, 10, 15, 20].map((up) => lay(up, { ...FLOOR, points: [at(10, 8), at(13, 8)] }))).toEqual([
      undefined,
      'ground',
      'ground',
      undefined,
    ]);
  });

  it('have whoever walks go by under them, where it is no taller than that', () => {
    const { battle } = met([['foe', dummy(HARDY), 14, 9]]);
    cast(battle, 'panels', { points: [at(10, 0), at(10, 7)], up: 10 });
    const down = reachFor(battle, fighterIn(battle, 'foe'), Infinity);
    expect(down.feet[at(10, 4)]).toBeLessThan(Infinity);
    expect([1, 2, 3].map((span) => hasRoom(battle.ground, { at: at(9, 3), span }))).toEqual([true, true, false]);
    expect(battle.ground.cells[at(10, 4)]).toBe(0);
    expect(hasLine(battle.ground, { at: at(8, 4), span: 1 }, { at: at(12, 4), span: 1 })).toBe(true);
    expect(hasLine(battle.ground, { at: at(8, 4), span: 1, up: 10 }, { at: at(12, 4), span: 1, up: 10 })).toBe(false);
  });

  it('cost one that flies beneath them no feet for going up over them', () => {
    const { battle } = met([['foe', dummy({ ...HARDY, speed: { walk: 30, fly: 60 } }), 14, 4]]);
    cast(battle, 'panels', { points: [at(10, 0), at(10, 7)], up: 10 });
    battle.turn = 'foe';
    expect(reachFor(battle, fighterIn(battle, 'foe'), 60).feet[at(7, 4)]).toBe(35);
    const big = met([['foe', dummy({ ...HARDY, size: 'large', speed: { walk: 30, fly: 60 } }), 15, 9]]).battle;
    cast(big, 'panels', { points: [at(10, 0), at(10, 19)], flat: true, up: 5 });
    big.turn = 'foe';
    expect(reachFor(big, fighterIn(big, 'foe'), 60).feet[at(7, 9)]).toBeGreaterThan(40);
  });

  it('push whoever is as high up as they are, over the heads of others, and nobody beneath them', () => {
    const { battle, caster } = met([
      ['up', dummy(HARDY), 10, 9, 15],
      ['down', dummy(HARDY), 10, 10],
      ['near', dummy(HARDY), 9, 9],
      ['by', dummy(HARDY), 11, 9, 15],
    ]);
    const lay = layWall(battle, caster, wayOf(battle, 'panels'), { ...ACROSS, up: 10, pushes: { up: at(9, 9) } });
    expect([...lay.pushed]).toEqual([['up', at(9, 9)]]);
    const { pushed } = layWall(battle, caster, wayOf(battle, 'panels'), {
      ...ACROSS,
      up: 10,
      pushes: { up: at(11, 9) },
    });
    expect(pushed.get('up')).not.toBe(at(11, 9));
  });
});

describe('a floor of force hung up off the ground', () => {
  /** A floor hung twenty feet up, and somebody held up over it, let go of. */
  function onTop(creature: Creature = dummy(HARDY), others: readonly Other[] = []) {
    const { battle } = met([['foe', creature, 11, 9, 40], ...others]);
    cast(battle, 'panels', { ...FLOOR, up: 20 });
    const beats = letGoOf(battle, 'foe', rolls([3, 6], [4, 6]));
    battle.turn = 'foe';
    return { battle, foe: fighterIn(battle, 'foe'), beats };
  }

  it('has whoever falls on it fall no farther, and go about on it alone, over the heads of those beneath', () => {
    const { battle, foe, beats } = onTop(dummy(HARDY), [['under', dummy(HARDY), 12, 9]]);
    expect(beats).toContainEqual({ is: 'fall', who: 'foe', feet: 20 });
    expect([foe.up, foe.overhead, foe.hp, isOffFloor(foe)]).toEqual([20, true, 193, true]);
    foe.effects = [];
    const { feet, stops } = reachFor(battle, foe, 60);
    const isIn = (cell: number): boolean => feet[cell] < Infinity;
    expect([...feet.keys()].filter(isIn)).toEqual(
      [9, 10].flatMap((row) => [10, 11, 12, 13].map((col) => at(col, row)))
    );
    expect(stops(at(12, 9))).toBe(true);
    walk(battle, foe, [foe.at, at(12, 9)], 30, rolls());
    expect([foe.at, foe.up, foe.overhead]).toEqual([at(12, 9), 20, true]);
    const under = fighterIn(battle, 'under');
    battle.turn = 'under';
    expect(reachFor(battle, under, 60).stops(at(11, 9))).toBe(true);
    expect(isUnshut(battle.ground, foe, under)).toBe(false);
    expect([hasLine(battle.ground, foe, under), hasSight(battle.ground, foe, under)]).toEqual([false, true]);
  });

  it('has one on it jump off to any side, and fall, with nobody there to come down on', () => {
    const { battle, foe } = onTop(dummy(HARDY), [['under', dummy(HARDY), 11, 8]]);
    foe.effects = [];
    expect(waysDown(battle, foe)).toEqual([{ way: 'jumps', asks: true, isReady: true }]);
    expect(cellsDown(battle, foe, 'jumps')).toEqual([at(10, 8), at(12, 8)]);
    expect(cellsDown(battle, foe, 'climbs')).toEqual([]);
    const use = handUsesOf(battle, foe).find(({ name }) => name === 'Jump Down')!;
    expect([use.asks, use.isReady]).toEqual(['place', true]);
    const beats = goDown(battle, foe, 'jumps', at(12, 8), rolls([5, 6], [5, 6]));
    expect(beats.map(({ is }) => is).slice(0, 2)).toEqual(['walk', 'fall']);
    expect([foe.at, foe.up, foe.overhead, foe.spent.feet]).toEqual([at(12, 8), undefined, undefined, 5]);
    expect([foe.hp, foe.effects.some(({ name }) => name === 'falling')]).toEqual([183, true]);
    expect(waysDown(battle, foe)).toEqual([]);
  });

  it('has one on it jump off to no cell of its own, past no wall, on to nobody up there, and with the feet for it', () => {
    const { battle, foe } = onTop(dummy(HARDY), [['beside', dummy(HARDY), 11, 8, 20]]);
    foe.effects = [];
    expect(cellsDown(battle, foe, 'jumps')).toEqual([at(10, 8), at(12, 8)]);
    expect(goDown(battle, foe, 'jumps', at(12, 9), rolls())).toEqual([]);
    expect([foe.at, foe.up]).toEqual([at(11, 9), 20]);
    foe.spent.feet = 25;
    expect(cellsDown(battle, foe, 'jumps')).toHaveLength(2);
    foe.spent.feet = 30;
    expect(cellsDown(battle, foe, 'jumps')).toEqual([]);
    foe.spent.feet = 0;
    battle.ground.cells[at(11, 8)] |= GROUND.solid;
    expect(cellsDown(battle, foe, 'jumps')).toEqual([]);
  });

  it('has one that is nobody’s to steer jump off after its foes where the fall is not too hard on it', () => {
    const { battle, foe } = onTop();
    foe.effects = [];
    const prey = [fighterIn(battle, 'a')];
    const isEdge = brinksOver(battle, foe, prey);
    expect([at(10, 9), at(11, 9), at(12, 10)].map(isEdge)).toEqual([true, true, true]);
    foe.hp = 13;
    expect(goDownAfter(battle, foe, prey, rolls())).toBeNull();
    expect(brinksOver(battle, foe, prey)(at(10, 9))).toBe(false);
    foe.hp = 14;
    expect(goDownAfter(battle, foe, [], rolls())).toBeNull();
    expect(goDownAfter(battle, foe, prey, rolls([1, 6], [1, 6]))?.some(({ is }) => is === 'fall')).toBe(true);
    expect(foe.up).toBeUndefined();
  });

  it('has one that flies in low over it come down on to it, not into it', () => {
    const { battle } = met([['foe', dummy({ ...HARDY, speed: { walk: 30, fly: 60 } }), 14, 9, 25]]);
    cast(battle, 'panels', { ...FLOOR, up: 20 });
    const foe = fighterIn(battle, 'foe');
    foe.effects = [];
    battle.turn = 'foe';
    const way = [14, 13, 12, 11, 10].map((col) => at(col, 9));
    walk(battle, foe, way, 20, rolls(), { aim: 20 });
    expect([foe.at, foe.up]).toEqual([at(10, 9), 20]);
    foe.overhead = undefined;
    walk(battle, foe, [at(10, 9), at(11, 9), at(12, 9)], 10, rolls());
    expect([foe.at, foe.up]).toEqual([at(12, 9), 20]);
  });

  it('is gone about on by whoever is right on it, and not by one still up in the air over it', () => {
    const { battle } = met([
      ['foe', dummy(HARDY), 11, 9, 40],
      ['foe2', dummy({ ...HARDY, speed: { walk: 30, fly: 60 } }), 13, 9, 40],
    ]);
    cast(battle, 'panels', { ...FLOOR, up: 20 });
    const [foe, bird] = ['foe', 'foe2'].map((id) => fighterIn(battle, id));
    foe.effects = [{ name: 'x', from: 'a', boon: { lofted: 20 } }];
    bird.effects = [];
    const seen = () => [foe, bird].map(({ up, overhead }) => [up, overhead]);
    expect(letFall(battle, rolls())).toEqual([]);
    expect(seen()).toEqual([
      [40, undefined],
      [40, undefined],
    ]);
    foe.up = bird.up = 20;
    letFall(battle, rolls());
    expect(seen()).toEqual([
      [20, true],
      [20, true],
    ]);
  });

  it('has nobody break a fall that ends on it before it would harm', () => {
    const { battle } = met([
      ['pal', dummy({ hp: 3 }), 11, 9, 25],
      ['mage', casterOf({ 'feather-fall': 1 }, HARDY), 6, 9],
    ]);
    cast(battle, 'panels', { ...FLOOR, up: 20 });
    const beats = letGoOf(battle, 'pal', rolls([6, 6], [6, 6]));
    expect(beats.map(({ is }) => is)).toEqual(['fall']);
    expect(fighterIn(battle, 'mage').reacted).toBeFalsy();
  });

  it('lets down whoever is on it as it ends, beside whoever stands beneath', () => {
    const { battle, foe } = onTop(dummy(HARDY), [['under', dummy(HARDY), 11, 9]]);
    const beats = stopHolding(battle, fighterIn(battle, 'a'));
    beats.push(...letFall(battle, rolls([1, 6], [1, 6])));
    expect(beats).toContainEqual({ is: 'fall', who: 'foe', feet: 20 });
    expect([foe.up, foe.overhead]).toEqual([undefined, undefined]);
    expect(foe.at).not.toBe(at(11, 9));
    expect(battle.ground.raised).toBeUndefined();
  });

  it('lifts one whose space it cuts up on to it, or puts it under it where its caster says and there is room', () => {
    const big = dummy({ ...HARDY, size: 'large' });
    const { battle, caster } = met([['foe', big, 11, 9]]);
    const panels = wayOf(battle, 'panels');
    expect([...layWall(battle, caster, panels, { ...FLOOR, up: 5 }).lifted!]).toEqual([['foe', ['over']]]);
    expect(layWall(battle, caster, panels, { ...FLOOR, up: 10 }).lifted).toBeUndefined();
    const foe = fighterIn(battle, 'foe');
    liftUp(foe, 5);
    const lifted = (lifts?: WallLaid['lifts']) => layWall(battle, caster, panels, { ...FLOOR, up: 10, lifts }).lifted;
    expect([...lifted()!]).toEqual([['foe', ['under', 'over']]]);
    expect([...lifted({ foe: 'over' })!]).toEqual([['foe', ['over', 'under']]]);
    battle.ground = { ...battle.ground, ceiling: { high: 15, cells: { get: () => true } } };
    expect([...lifted({ foe: 'over' })!]).toEqual([['foe', ['under']]]);
    foe.effects = [];
    foe.up = undefined;
    expect(layWall(battle, caster, panels, { ...FLOOR, up: 5 }).lifted).toEqual(new Map([['foe', ['over']]]));
    battle.ground = { ...battle.ground, ceiling: { high: 10, cells: { get: () => true } } };
    expect(layWall(battle, caster, panels, { ...FLOOR, up: 5 }).fault).toBe('cramped');
  });

  it('lifts nobody on to it into a wall that hangs over it there', () => {
    const { battle, caster } = met([['foe', dummy({ ...HARDY, size: 'large' }), 11, 9, 10]]);
    const lifted = () => [...layWall(battle, caster, wayOf(battle, 'panels'), { ...FLOOR, up: 15 }).lifted!];
    expect(lifted()).toEqual([['foe', ['under', 'over']]]);
    cast(battle, 'panels', { points: [at(11, 8), at(11, 11)], up: 20 });
    expect(lifted()).toEqual([['foe', ['under']]]);
  });

  it('has one it puts under it stand on the ground where there is no more room than that', () => {
    const { battle } = met([['foe', dummy({ ...HARDY, size: 'large' }), 11, 9, 5]]);
    cast(battle, 'panels', { ...FLOOR, up: 10, lifts: { foe: 'under' } });
    expect(fighterIn(battle, 'foe').up).toBeUndefined();
  });

  it('has one it lifts stand on it from then on', () => {
    const { battle } = met([['foe', dummy({ ...HARDY, size: 'large' }), 11, 9]]);
    const beats = cast(battle, 'panels', { ...FLOOR, up: 5 });
    const foe = fighterIn(battle, 'foe');
    expect(beats).toContainEqual({ is: 'rise', who: 'foe', up: 5 });
    expect([foe.up, foe.overhead, floorUnder(battle, foe)]).toEqual([5, true, 5]);
    battle.turn = 'foe';
    foe.spent = freshTurn();
    expect(reachFor(battle, foe, 30).feet[at(8, 9)]).toBe(Infinity);
    expect(reachFor(battle, foe, 30).feet[at(12, 9)]).toBe(5);
  });

  it('has nobody held up in the air come through it, up or down', () => {
    const { battle } = met([['foe', dummy(HARDY), 11, 9, 30]]);
    cast(battle, 'panels', { ...FLOOR, up: 20 });
    const foe = fighterIn(battle, 'foe');
    const b = fighterIn(battle, 'a');
    expect(heightsOf(battle, b, foe, 20, 60)).toEqual([20, 25, 35, 40, 45, 50]);
    foe.up = 5;
    expect(heightsOf(battle, b, foe, 20, 60)).toEqual([0, 10, 15]);
    expect([headroomOf(battle.ground, foe), headroomOf(battle.ground, { ...foe, up: 20 })]).toEqual([15, Infinity]);
  });

  it('is come down on by one that flies over it, and gone under by one that flies beneath', () => {
    const bird = dummy({ ...HARDY, speed: { walk: 30, fly: 60 } });
    const { battle } = met([['foe', bird, 15, 9, 30]]);
    cast(battle, 'panels', { ...FLOOR, up: 20 });
    const foe = fighterIn(battle, 'foe');
    foe.effects = [];
    battle.turn = 'foe';
    walk(
      battle,
      foe,
      [15, 14, 13, 12].map((col) => at(col, 9)),
      60,
      rolls(),
      { aim: 20 }
    );
    expect([foe.at, foe.up]).toEqual([at(12, 9), 20]);
    foe.up = undefined;
    foe.overhead = undefined;
    foe.spent = freshTurn();
    expect(reachFor(battle, foe, 60).stops(at(11, 9))).toBe(true);
  });
});

describe('a dome and a globe of force hung up off the ground', () => {
  it('have whoever comes down on the dome slide off beside it, and leave the way in from beneath open', () => {
    const { battle } = met([['foe', dummy(HARDY), 12, 10, 40]]);
    cast(battle, 'dome', { points: [at(12, 10)], up: 10 });
    const [{ high, low, roof }] = battle.ground.raised!;
    expect([high, low, roof!.has(at(12, 10)), roof!.has(at(10, 10))]).toEqual([20, 10, true, true]);
    const middle = { at: at(12, 10), span: 1 };
    expect(hasLine(battle.ground, middle, { ...middle, up: 10 })).toBe(true);
    expect(hasLine(battle.ground, middle, { ...middle, up: 20 })).toBe(false);
    expect(hasLine(battle.ground, { ...middle, up: 10 }, { at: at(6, 10), span: 1, up: 10 })).toBe(false);
    expect(floorUnder(battle, { ...middle, up: 40 })).toBe(0);
    const beats = letGoOf(battle, 'foe', rolls([1, 6], [1, 6], [1, 6], [1, 6]));
    const foe = fighterIn(battle, 'foe');
    expect(roof!.has(foe.at)).toBe(false);
    expect(beats).toContainEqual({ is: 'fall', who: 'foe', feet: 40 });
    expect(foe.up).toBeUndefined();
  });

  it('have a dome on the ground keep out whoever falls on it too', () => {
    const { battle } = met([['foe', dummy(HARDY), 12, 10, 40]]);
    cast(battle, 'dome', { points: [at(12, 10)] });
    const foe = fighterIn(battle, 'foe');
    expect(isUnshut(battle.ground, foe, { at: foe.at, span: 1 })).toBe(false);
    letGoOf(battle, 'foe', rolls([1, 6], [1, 6], [1, 6], [1, 6]));
    expect(battle.ground.raised![0].roof!.has(foe.at)).toBe(false);
  });

  it('hang a globe with its foot as high as it is told, about nobody, under the ceiling', () => {
    const { battle, caster } = met();
    const globe = wayOf(battle, 'globe');
    const lay = (up: number) => layWall(battle, caster, globe, { points: [at(12, 10)], up });
    expect(lay(20)).toMatchObject({ hung: { at: at(11, 9), span: 3, up: 20 } });
    expect([lay(110).fault, lay(115).fault, lay(120).fault]).toEqual([undefined, undefined, 'far']);
    expect(layWall(battle, caster, globe, { points: [at(0, 0)], up: 20 }).fault).toBe('ground');
    battle.ground = { ...battle.ground, ceiling: { high: 30, cells: { get: () => true } } };
    expect([lay(15).fault, lay(20).fault]).toEqual([undefined, 'ground']);
    cast(battle, 'globe', { points: [at(12, 10)], up: 15 });
    expect(battle.standing[0].shell).toMatchObject({ up: 15, span: 3 });
  });
});

describe('what unmakes force', () => {
  it('is aimed at a wall hung up there as far off as that hangs', () => {
    const { battle, caster } = met();
    cast(battle, 'panels', { ...ACROSS, up: 60 });
    const spell = rulesShelf('5.2.1').spells.find(({ id }) => id === 'disintegrate')!;
    expect(unmadeAt(battle, caster, spell, at(10, 9))).toMatchObject({ is: 'whole' });
    battle.standing[0].wall!.up = 65;
    expect(unmadeAt(battle, caster, spell, at(10, 9))).toBeUndefined();
  });

  it('is aimed at over the head of a wall that hides the ground beneath it', () => {
    const { battle, caster } = met();
    cast(battle, 'panels', { ...ACROSS, up: 40 });
    const spell = rulesShelf('5.2.1').spells.find(({ id }) => id === 'disintegrate')!;
    const marks = new Map(Array.from({ length: COLS }, (_, row) => [at(7, row), GROUND.solid | GROUND.opaque]));
    for (const [cell, bits] of marks) battle.ground.cells[cell] |= bits;
    battle.ground = { ...battle.ground, raised: [...battle.ground.raised!, { high: 10, marks }] };
    expect(unmadeAt(battle, caster, spell, at(10, 9))).toMatchObject({ is: 'whole' });
  });
});

describe('the space one takes up on what hangs over the ground', () => {
  it('is on a level with another where they are as high up in any of it, and not one right over the other', () => {
    const space = (up: number, span = 1) => ({ at: 0, span, up });
    expect([0, 5, 10, 15].map((up) => isLevelWith(space(up), space(5, 2)))).toEqual([false, true, true, false]);
    expect(isLevelWith({ at: 0, span: 1 }, { at: 9, span: 1 })).toBe(true);
  });

  it('is as high up wherever it goes there', () => {
    const { battle } = met([['foe', dummy(HARDY), 11, 9, 20]]);
    cast(battle, 'panels', { ...FLOOR, up: 20 });
    letGoOf(battle, 'foe');
    const foe = fighterIn(battle, 'foe');
    expect(foe.overhead).toBe(true);
    expect(spaceAt(battle.ground, foe, at(12, 9))).toEqual({ at: at(12, 9), span: 1, up: 20 });
    expect(hasRoom(battle.ground, { at: at(12, 9), span: 1, up: 20 }, true)).toBe(true);
    expect(battle.ground.cells[at(12, 9)] & GROUND.solid).toBe(0);
  });
});
