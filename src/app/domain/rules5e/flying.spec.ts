import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { letGo } from '@axe/domain/rules5e/conditions';
import { goesByAir } from '@axe/domain/rules5e/flying';
import { release } from '@axe/domain/rules5e/grappling';
import { bring } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { reachFor, reachOfOwn, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row = 5): number => row * COLS + col;
const FLIER = { walk: 30, fly: 60 } as const;

type Told<K extends Beat['is']> = Extract<Beat, { is: K }>;
const told = <K extends Beat['is']>(beats: readonly Beat[], is: K): Told<K>[] =>
  beats.filter((beat): beat is Told<K> => beat.is === is);

/** One that flies so many feet up at the fifth column, and a foe that strikes from near at another, on open ground. */
function aloft(
  up: number,
  {
    me: own = {},
    foe = {},
    at = [12, 5],
    edition = '5.2.1',
  }: {
    me?: Partial<Creature>;
    foe?: Partial<Creature>;
    at?: readonly [number, number];
    edition?: RulesEdition;
  } = {}
) {
  const battle = battleOf(
    [
      ['me', dummy({ hp: 100, speed: FLIER, ...own }), 5, 5],
      ['foe', dummy({ hp: 100, ...foe }), at[0], at[1]],
    ],
    { edition }
  );
  const me = fighterIn(battle, 'me');
  me.up = up || undefined;
  return { battle, me, foe: fighterIn(battle, 'foe') };
}

/** Where somebody is, over which column and how high up. */
const placeOf = ({ at, up = 0 }: Fighter): [number, number] => [at % COLS, up];

/** Puts a wall so many feet high on some cells of the fight. */
function wallOn(battle: Battle, high: number, ...cells: number[]): void {
  const ground = openGround(COLS, COLS);
  const bits = GROUND.solid | GROUND.opaque;
  for (const one of cells) ground.cells[one] |= bits;
  battle.ground = { ...ground, blocks: [{ high, marks: new Map(cells.map((one) => [one, bits])) }] };
}

/** A whole column of cells, with no way round them. */
const across = (col: number): number[] => Array.from({ length: COLS }, (_, row) => cell(col, row));

describe('one that goes along a way through the air', () => {
  it('stays as high as it is where nothing has it be at another height', () => {
    const { battle, me } = aloft(30);
    const beats = walk(battle, me, [cell(5), cell(6), cell(7)], 60, rolls());
    expect([placeOf(me), me.spent.feet, told(beats, 'rise')]).toEqual([[7, 30], 10, []]);
    expect(told(beats, 'walk')).toEqual([
      { is: 'walk', who: 'me', way: [5, 6, 7].map((col) => cell(col)), feet: 10, how: 'fly' },
    ]);
  });

  it('comes down on the way across for nothing more, and straight down for the rest', () => {
    const { battle, me } = aloft(30);
    const beats = walk(battle, me, [cell(5), cell(6), cell(7)], 60, rolls(), { aim: 0 });
    expect([placeOf(me), me.spent.feet]).toEqual([[7, 0], 30]);
    expect(told(beats, 'walk')).toEqual([
      {
        is: 'walk',
        who: 'me',
        way: [5, 6, 7, 7, 7, 7, 7].map((col) => cell(col)),
        ups: [30, 25, 20, 15, 10, 5, 0],
        feet: 30,
        how: 'fly',
      },
    ]);
    expect(told(beats, 'rise')).toEqual([{ is: 'rise', who: 'me', up: 0 }]);
  });

  it('gets as far toward the height it means to be at as its feet take it', () => {
    const { battle, me } = aloft(40);
    const beats = walk(battle, me, [cell(5), cell(6)], 15, rolls(), { aim: 0 });
    expect([placeOf(me), me.spent.feet, told(beats, 'rise')]).toEqual([
      [6, 25],
      15,
      [{ is: 'rise', who: 'me', up: 25 }],
    ]);
  });

  it('rises before it goes across, as far as that takes it more than the way does', () => {
    const { battle, me } = aloft(0);
    walk(battle, me, [cell(5), cell(6), cell(7), cell(8)], 60, rolls(), { aim: 20 });
    expect([placeOf(me), me.spent.feet]).toEqual([[8, 20], 20]);
  });

  it('goes straight up where it is, and down again, a foot of moving for each', () => {
    const { battle, me } = aloft(0);
    const up = walk(battle, me, [cell(5)], 60, rolls(), { aim: 20 });
    expect([placeOf(me), me.spent.feet, told(up, 'walk')[0].ups]).toEqual([[5, 20], 20, [0, 5, 10, 15, 20]]);
    walk(battle, me, [cell(5)], 40, rolls(), { aim: 0 });
    expect([placeOf(me), me.spent.feet]).toEqual([[5, 0], 40]);
  });

  it('is none that lies down, or that magic only holds up there', () => {
    const { battle, me } = aloft(0);
    expect(goesByAir(me)).toBe(true);
    bring(battle, me, { is: 'prone' }, { name: 'x', by: 'foe' });
    expect(goesByAir(me)).toBe(false);
    walk(battle, me, [cell(5)], 60, rolls(), { aim: 20 });
    expect(placeOf(me)).toEqual([5, 0]);
    const held = aloft(20);
    held.me.effects.push({ name: 'levitate', from: 'me', boon: { lofted: 20 } });
    expect(goesByAir(held.me)).toBe(false);
    const walker = aloft(0, { me: { speed: { walk: 30 } } });
    expect(goesByAir(walker.me)).toBe(false);
  });

  it('falls from as high as it is where it is struck down on its way', () => {
    const { battle, me } = aloft(5, { me: { hp: 1 }, at: [6, 5] });
    const beats = walk(battle, me, [cell(5), cell(4), cell(3)], 60, rolls([15, 20]));
    expect([placeOf(me), told(beats, 'fall')]).toEqual([[5, 0], [{ is: 'fall', who: 'me', feet: 5 }]]);
  });

  it('draws a blow as it rises out of a reach, and none as it goes over one that does not reach it', () => {
    const { battle, me } = aloft(0, { at: [6, 5] });
    const rising = walk(battle, me, [cell(5)], 60, rolls([2, 20]), { aim: 20 });
    expect(told(rising, 'attack').map(({ who }) => who)).toEqual(['foe']);
    fighterIn(battle, 'foe').reacted = undefined;
    const over = walk(
      battle,
      me,
      [5, 6, 7, 8].map((col) => cell(col)),
      60,
      rolls()
    );
    expect([told(over, 'attack'), placeOf(me)]).toEqual([[], [8, 20]]);
  });
});

describe('others in the way of one that goes through the air', () => {
  it('are gone over, and gone under where they are up themselves, by one on foot too', () => {
    const { battle, me, foe } = aloft(0, { at: [7, 5] });
    battle.ground = { ...battle.ground, cells: battle.ground.cells.slice() };
    for (let row = 0; row < COLS; row++)
      if (row !== 5) battle.ground.cells[cell(7, row)] = GROUND.solid | GROUND.opaque;
    expect(reachFor(battle, me, 60, 0).feet[cell(9)]).toBe(20);
    battle.ground = { ...battle.ground, ceiling: { high: 5, cells: { get: () => true } } };
    expect(reachFor(battle, me, 60, 0).feet[cell(9)]).toBe(Infinity);
    me.creature = { ...me.creature, speed: { walk: 30 } };
    expect(reachFor(battle, me, 60, 0).feet[cell(9)]).toBe(Infinity);
    foe.up = 10;
    expect(reachFor(battle, me, 60, 0).feet[cell(9)]).toBe(20);
  });

  it('let nobody stay in their space, but over it or under it', () => {
    const { battle, me, foe } = aloft(0, { at: [7, 5] });
    const stops = (aim: number): boolean => reachFor(battle, me, 60, 0, false, { aim }).stops(foe.at);
    expect([stops(0), stops(5), stops(30)]).toEqual([false, true, true]);
    foe.up = 5;
    const upThere = (aim: number): number => reachFor(battle, me, 60, 0, false, { aim }).up(foe.at);
    expect([upThere(0), upThere(5), upThere(10)]).toEqual([0, 0, 10]);
  });

  it('are slow to go through by the older rules, unless there is room over them', () => {
    const { battle, me, foe } = aloft(0, { edition: '5.1', at: [7, 5] });
    foe.side = 'party';
    battle.ground = { ...battle.ground, ceiling: { high: 5, cells: { get: () => true } } };
    for (let row = 0; row < COLS; row++)
      if (row !== 5) battle.ground.cells[cell(7, row)] = GROUND.solid | GROUND.opaque;
    expect(reachFor(battle, me, 60, 0).feet[cell(9)]).toBe(25);
    battle.ground = { ...battle.ground, ceiling: undefined };
    expect(reachFor(battle, me, 60, 0).feet[cell(9)]).toBe(20);
  });
});

describe('walls in the way of one that goes through the air', () => {
  it('are gone over for the feet up and down they are higher than the way across takes it', () => {
    const { battle, me } = aloft(0, { at: [12, 15] });
    wallOn(battle, 20, ...across(8));
    const { feet, stops } = reachOfOwn(battle, me, 200);
    expect([feet[cell(9)], feet[cell(11)], feet[cell(14)], stops(cell(8))]).toEqual([50, 50, 55, false]);
  });

  it('are gone past with nothing more by one that is higher up than they are', () => {
    const { battle, me } = aloft(20);
    wallOn(battle, 20, ...across(8));
    const { feet, up } = reachOfOwn(battle, me, 200);
    expect([feet[cell(9)], up(cell(9))]).toEqual([20, 20]);
    me.up = 15;
    expect(reachOfOwn(battle, me, 200).feet[cell(9)]).toBe(25);
  });

  it('are no way out where the ceiling is too low over them', () => {
    const { battle, me } = aloft(0);
    wallOn(battle, 20, ...across(8));
    battle.ground = { ...battle.ground, ceiling: { high: 20, cells: { get: () => true } } };
    expect(reachOfOwn(battle, me, Infinity).feet[cell(9)]).toBe(Infinity);
    battle.ground = { ...battle.ground, ceiling: { high: 25, cells: { get: () => true } } };
    expect(reachOfOwn(battle, me, Infinity).feet[cell(9)]).toBe(50);
  });
});

describe('one that flies off with somebody it holds', () => {
  const holding = (edition: RulesEdition) => {
    const { battle, me, foe } = aloft(0, { edition, at: [6, 5] });
    foe.effects.push({ name: 'Grapple', from: 'me', condition: 'grappled', escape: 30 });
    foe.reacted = true;
    return { battle, me, foe };
  };

  it.each([
    ['5.1', 40],
    ['5.2.1', 40],
  ] as const)('takes that one up with it, for as many feet more as dragging costs: %s', (edition, feet) => {
    const { battle, me, foe } = holding(edition);
    walk(battle, me, [cell(5)], 60, rolls(), { aim: 20 });
    expect([me.up, foe.up, me.spent.feet]).toEqual([20, 20, feet]);
    settleStanding(battle, rolls());
    expect(foe.up).toBe(20);
  });

  it('has it fall as it lets go', () => {
    const { battle, me, foe } = holding('5.2.1');
    walk(battle, me, [cell(5)], 60, rolls(), { aim: 20 });
    release(me, foe);
    const beats = settleStanding(battle, rolls([3, 6], [4, 6]));
    expect([told(beats, 'fall'), dealtTo(beats, 'foe'), foe.up]).toEqual([
      [{ is: 'fall', who: 'foe', feet: 20 }],
      { bludgeoning: 7 },
      undefined,
    ]);
  });

  it('sets it down with itself, and leaves it on the ground', () => {
    const { battle, me, foe } = holding('5.2.1');
    walk(battle, me, [cell(5)], 60, rolls(), { aim: 10 });
    walk(battle, me, [cell(5), cell(4)], 60, rolls(), { aim: 0 });
    expect([placeOf(me), foe.up ?? 0]).toEqual([[4, 0], 0]);
    expect(letGo(battle, me)).toEqual([]);
  });
});
