import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isHere } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside, mayComeBack } from '@axe/domain/rules5e/casting-aside';
import type { FloorThing } from '@axe/domain/rules5e/floor-facts';
import { isKeptAway } from '@axe/domain/rules5e/forbidden-ground';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { secondsBack } from '@axe/domain/rules5e/travelling';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 30;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const WALL = GROUND.solid | GROUND.opaque;

/** A caster in a corner of a hall with one friend beside it, one a little off and one far off, and a foe at the end. */
function hall(
  spell: string,
  { edition = '5.2.1', things = [], hex = false }: { edition?: RulesEdition; things?: FloorThing[]; hex?: boolean } = {}
): { battle: Battle; me: Fighter; pal: Fighter; off: Fighter; far: Fighter; foe: Fighter } {
  const ground = openGround(COLS, 20);
  if (hex) ground.grid.type = 1;
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: 7 }, { hp: 100 }), 2, 2],
      ['pal', dummy({ hp: 60 }), 3, 2],
      ['off', dummy({ hp: 60 }), 4, 2],
      ['far', dummy({ hp: 60 }), 2, 9],
      ['foe', dummy({ hp: 60 }), 28, 18],
    ],
    { edition, ground }
  );
  battle.floor = { things: () => things, doors: new Set(), natural: false, isKnown: () => true };
  const [me, pal, off, far, foe] = ['me', 'pal', 'off', 'far', 'foe'].map((id) => fighterIn(battle, id));
  return { battle, me, pal, off, far, foe };
}

type Hall = ReturnType<typeof hall>;

/** Has a spell cast with no fight on, or null where it may not be, its slots as they were before. */
function cast(
  { battle, me }: Pick<Hall, 'battle' | 'me'>,
  { at, way, draw = rolls() }: { at?: number; way?: string; draw?: () => number } = {}
): Beat[] | null {
  me.used = Object.fromEntries(Object.entries(me.used).filter(([name]) => !name.startsWith('slot:')));
  const use = asideUsesOf(battle, me).find((one) => one.sort === 'spell' && one.way === way && one.isReady);
  return use ? doAside(battle, me, { key: use.key, ...(at === undefined ? {} : { at }) }, draw) : null;
}

const face = (value: number): (() => number) => rolls([value, 100]);
const wroughtIn = (beats: readonly Beat[] | null): unknown[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'works' ? [beat.wrought] : []));
const feetTo = ({ battle }: Hall, one: Fighter, at: number): number =>
  feetBetween(battle.ground.grid, one, { at, span: 1 });

describe('a teleport over a distance', () => {
  const THERE = cell(20, 10);

  it.each(BOOKS)('takes its caster and those within 10 feet to a place in sight, by %s', (edition) => {
    const one = hall('teleport', { edition });
    expect(wroughtIn(cast(one, { at: THERE, draw: face(25) }))).toEqual([{ is: 'teleported', how: 'on', face: 25 }]);
    expect(one.me.at).toBe(THERE);
    for (const each of [one.pal, one.off]) expect(feetTo(one, each, THERE)).toBeLessThanOrEqual(5);
    expect(one.far.at).toBe(cell(2, 9));
    expect(one.foe.at).toBe(cell(28, 18));
  });

  it('goes by how well the place is known: better in sight than out of it', () => {
    const outcomes = (isBlocked: boolean): unknown[] =>
      [5, 6, 13, 14, 24, 25, 43, 44, 53, 54, 73, 74].map((value) => {
        const one = hall('teleport', { edition: '5.1' });
        if (isBlocked) for (let row = 0; row < 20; row++) one.battle.ground.cells[cell(12, row)] = WALL;
        const [first] = wroughtIn(cast(one, { at: THERE, draw: face(value) })) as { how: string }[];
        return first.how;
      });
    expect(outcomes(false)).toEqual([
      'mishap',
      ...['similar', 'similar'],
      ...['off', 'off'],
      ...['on', 'on', 'on', 'on', 'on', 'on', 'on'],
    ]);
    expect(outcomes(true)).toEqual([
      ...['mishap', 'mishap', 'mishap', 'mishap', 'mishap', 'mishap', 'mishap'],
      ...['similar', 'similar'],
      ...['off', 'off'],
      'on',
    ]);
  });

  it('harms all of them for 3d10 of force at a mishap, and is rolled for anew', () => {
    const one = hall('teleport');
    const tens = [1, 2, 3].map((): [number, number] => [5, 10]);
    const beats = cast(one, { at: THERE, draw: rolls([1, 100], ...tens, ...tens, ...tens, [90, 100]) });
    expect(wroughtIn(beats)).toMatchObject([{ how: 'mishap' }, { how: 'on' }]);
    expect([one.me, one.pal, one.off].map(({ hp, maxHp }) => maxHp - hp)).toEqual([15, 15, 15]);
    expect(one.far.hp).toBe(one.far.maxHp);
    expect(one.me.at).toBe(THERE);
  });

  it('comes out by a share of the way off the mark in one of eight ways by the older book', () => {
    const one = hall('teleport', { edition: '5.1' });
    const beats = cast(one, { at: cell(22, 10), draw: rolls([20, 100], [5, 10], [4, 10], [3, 8]) });
    expect(wroughtIn(beats)).toEqual([{ is: 'teleported', how: 'off', face: 20 }]);
    expect(one.me.at).toBe(cell(26, 10));
    expect(secondsBack(beats!)).toBe(0);
  });

  it('comes out miles off by the newer book, and is back once those are walked, whatever fight ends meanwhile', () => {
    const one = hall('teleport');
    const beats = cast(one, { at: THERE, draw: rolls([20, 100], [2, 12], [4, 12]) })!;
    expect(wroughtIn(beats)).toEqual([{ is: 'teleported', how: 'off', face: 20, miles: 6 }]);
    expect([one.me, one.pal, one.off, one.far].map(isHere)).toEqual([false, false, false, true]);
    expect(secondsBack(beats)).toBe(2 * 3600);
    clearAfterFight(one.battle.fighters, one.battle.standing);
    expect(isHere(one.me)).toBe(false);
    wearBetweenFights(one.battle, 2 * 600 - 1, rolls());
    expect(isHere(one.me)).toBe(false);
    wearBetweenFights(one.battle, 1, rolls());
    expect([one.me, one.pal, one.off].map(isHere)).toEqual([true, true, true]);
  });

  it('comes out where nothing of the place aimed at is in sight, where that is only much like it', () => {
    const one = hall('teleport');
    for (let row = 0; row < 20; row++) if (row !== 3) one.battle.ground.cells[cell(12, row)] = WALL;
    cast(one, { at: cell(10, 15), draw: face(10) });
    expect(one.me.at % COLS).toBeGreaterThan(12);
  });

  it('goes to no place the party knows nothing of, nor one somebody stands on', () => {
    const one = hall('teleport');
    for (let row = 0; row < 20; row++) one.battle.ground.cells[cell(12, row)] = WALL;
    one.battle.floor = { ...one.battle.floor!, isKnown: (at) => at !== THERE };
    expect(cast(one, { at: THERE })).toBeNull();
    expect(cast(one, { at: one.far.at })).toBeNull();
    expect(cast(one, { at: cell(20, 11), draw: face(100) })).not.toBeNull();
  });

  it('takes them on a floor of hexes alike', () => {
    const one = hall('teleport', { hex: true });
    cast(one, { at: THERE, draw: face(100) });
    expect(one.me.at).toBe(THERE);
    expect(feetTo(one, one.pal, THERE)).toBe(5);
  });
});

describe('a word that recalls its caster', () => {
  it.each(BOOKS)(
    'takes it and those beside it to the place it hallowed, from anywhere on the floor, by %s',
    (edition) => {
      const shrine: FloorThing = { id: 's', kind: 'shrine', cells: [cell(2, 5)], hallowed: true };
      const one = hall('word-of-recall', { edition, things: [shrine] });
      expect(cast(one, { way: 'recall' })).toBeNull();
      expect(wroughtIn(cast(one, { way: 'hallow' }))).toEqual([{ is: 'hallowed' }]);
      one.me.at = cell(25, 15);
      one.pal.at = cell(25, 16);
      expect(wroughtIn(cast(one, { way: 'recall' }))).toEqual([{ is: 'recalled' }]);
      expect(one.me.at).toBe(cell(2, 2));
      expect(feetTo(one, one.pal, cell(2, 2))).toBe(5);
      expect(one.far.at).toBe(cell(2, 9));
    }
  );

  it('hallows by a hallowed thing alone by the older book, and one place at a time', () => {
    expect(cast(hall('word-of-recall', { edition: '5.1' }), { way: 'hallow' })).toBeNull();
    const one = hall('word-of-recall');
    cast(one, { way: 'hallow' });
    one.me.at = cell(10, 10);
    cast(one, { way: 'hallow' });
    expect(one.battle.standing).toMatchObject([{ spell: 'word-of-recall', centre: cell(10, 10), forGood: true }]);
  });
});

describe('a way from tree to tree', () => {
  /** A tree by the caster and one far off. */
  function wood(edition: RulesEdition = '5.2.1'): Hall {
    const one = hall('transport-via-plants', { edition });
    one.battle.ground = {
      ...one.battle.ground,
      trees: [
        { at: cell(2, 4), span: 1 },
        { at: cell(24, 4), span: 1 },
      ],
    };
    return one;
  }

  it.each(BOOKS)('takes its caster and whoever gets there in time out beside another tree, by %s', (edition) => {
    const one = wood(edition);
    one.far.at = cell(2, 12);
    expect(cast(one, { at: cell(15, 10) })).toBeNull();
    expect(wroughtIn(cast(one, { at: cell(24, 5) }))).toEqual([{ is: 'rooted' }]);
    expect(one.me.at).toBe(cell(24, 5));
    expect([one.pal, one.off, one.far].every((each) => feetTo(one, each, cell(24, 5)) <= 10)).toBe(edition === '5.2.1');
    expect(feetTo(one, one.pal, cell(24, 5))).toBeLessThanOrEqual(10);
  });

  it('goes from no place without a tree by it, nor back out of the same one', () => {
    const one = wood();
    expect(cast(one, { at: cell(2, 5) })).toBeNull();
    one.me.at = cell(12, 12);
    expect(cast(one, { at: cell(24, 5) })).toBeNull();
  });
});

describe('going off to another plane', () => {
  it.each(BOOKS)('takes along those hand in hand, who stay till a spell brings them back, by %s', (edition) => {
    const one = hall('plane-shift', { edition });
    one.me.creature = casterOf({ light: 0, 'plane-shift': 7 }, { hp: 100 });
    expect(cast(one, { way: 'return' })).toBeNull();
    expect(wroughtIn(cast(one, { way: 'go' }))).toEqual([{ is: 'left', many: 2 }]);
    expect([one.me, one.pal, one.off, one.far].map(isHere)).toEqual([false, false, false, true]);
    clearAfterFight(one.battle.fighters, one.battle.standing);
    wearBetweenFights(one.battle, 100_000, rolls());
    expect(isHere(one.me)).toBe(false);

    expect(mayComeBack(one.battle, one.me)).toBe(true);
    expect(mayComeBack(one.battle, one.pal)).toBe(false);
    expect(new Set(asideUsesOf(one.battle, one.me).map(({ way }) => way))).toEqual(new Set(['return']));
    expect(wroughtIn(cast(one, { way: 'return' }))).toEqual([{ is: 'returned' }]);
    expect([one.me, one.pal, one.off].map(isHere)).toEqual([true, true, true]);
    expect(one.me.at).toBe(cell(2, 2));
  });

  it.each(BOOKS)('comes back beside ground forbidden to it, or not where all of it is, by %s', (edition) => {
    const one = hall('plane-shift', { edition });
    const { battle, me, pal } = one;
    cast(one, { way: 'go' });
    const ward = { spell: 'forbiddance', from: 'foe', level: 6, dc: 15, bonus: 7, plus: 4, turns: 14_400 };
    battle.standing.push({ ...ward, cells: Array.from(battle.ground.cells, (_, at) => at) });
    expect([cast(one, { way: 'return' }), isHere(me)]).toEqual([null, false]);
    const forbidden = [...Array(8).keys()].flatMap((row) => [...Array(8).keys()].map((col) => cell(col, row)));
    battle.standing[0].cells = forbidden;
    const was = me.at;
    expect([isKeptAway(battle, me), me.at]).toEqual([false, was]);
    expect(wroughtIn(cast(one, { way: 'return' }))).toEqual([{ is: 'returned' }]);
    expect([me, pal].map((each) => isHere(each) && !forbidden.includes(each.at))).toEqual([true, true]);
    expect(me.at).not.toBe(pal.at);
  });

  it('has its caster stay off without a slot to come back by', () => {
    const one = hall('plane-shift');
    cast(one, { way: 'go' });
    one.me.used = { 'slot:7': 1, 'slot:8': 1, 'slot:9': 1 };
    expect(mayComeBack(one.battle, one.me)).toBe(false);
    expect(one.me.gone).toBe(true);
  });

  it('sends one touched off by the older book alone, where the blow lands and they fail a charisma save', () => {
    for (const [saved, gone] of [
      [20, false],
      [1, true],
    ] as const) {
      const one = hall('plane-shift', { edition: '5.1' });
      one.foe.at = cell(2, 3);
      const use = usesOf(one.battle, one.me, 'action').find(({ cast: by }) => by?.way === 'banish')!;
      perform(one.battle, one.me, use, { targets: ['foe'] }, rolls([18, 20], [saved, 20]));
      expect(one.foe.gone === true).toBe(gone);
    }
    const newer = hall('plane-shift');
    expect(usesOf(newer.battle, newer.me, 'action').some(({ cast: by }) => by?.way === 'banish')).toBe(false);
  });
});
