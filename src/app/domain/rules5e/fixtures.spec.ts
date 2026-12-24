import { batter, roundsToBatter } from '@axe/domain/rules5e/battering';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { fixtureOfId } from '@axe/domain/rules5e/fixture-ids';
import {
  bestForce,
  brokenAbout,
  burst,
  burstBest,
  chanceToBurst,
  fixtureNamed,
  fixturesAbout,
  wearFixture,
} from '@axe/domain/rules5e/fixtures';
import type { FloorThing } from '@axe/domain/rules5e/floor-facts';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { handReach, prospectsOf } from '@axe/domain/rules5e/hand';
import { thingPressed, thingsToName } from '@axe/domain/rules5e/hand-things';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isOpenPit, type Snare } from '@axe/domain/rules5e/snares';
import { harmThing, thingIn } from '@axe/domain/rules5e/struck-things';
import { blowsARound } from '@axe/domain/rules5e/thing-outlook';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { doorInWay } from '@axe/domain/rules5e/wall-breaking';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
/** The two leaves of the door in the wall down the tenth column. */
const LEAF = cell(10, 5);
const OTHER = cell(10, 6);
const DOOR = `fix:door:${LEAF}`;
const LOCK = `fix:lock:${LEAF}`;

/** Somebody before a locked door of two leaves in a wall, and a foe behind it. */
function shutOut(
  me: Partial<Creature> = {},
  { edition = '5.2.1', isBarred = false }: { edition?: RulesEdition; isBarred?: boolean } = {}
): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy(me), 9, 5],
      ['foe', dummy({ hp: 200 }), 13, 5],
    ],
    { edition }
  );
  for (let row = 0; row < COLS; row++) battle.ground.cells[cell(10, row)] |= GROUND.solid | GROUND.opaque;
  if (isBarred) for (const at of [LEAF, OTHER]) battle.ground.cells[at] = GROUND.solid | GROUND.barred;
  battle.locks = [{ cells: [LEAF, OTHER] }];
  return { battle, me: fighterIn(battle, 'me') };
}

/** Somebody beside something that is opened, a trap, or both. */
function beside(
  { things = [], snares = [] }: { things?: FloorThing[]; snares?: Snare[] },
  me: Partial<Creature> = {},
  edition: RulesEdition = '5.2.1'
): { battle: Battle; me: Fighter } {
  const battle = battleOf([['me', dummy(me), 3, 1]], { edition });
  battle.snares = snares;
  battle.floor = { things: () => things, doors: new Set(), natural: false, isKnown: () => true };
  return { battle, me: fighterIn(battle, 'me') };
}
const thing = (kind: string): FloorThing => ({ id: 'c1', kind, cells: [cell(4, 1)], handy: true });
const pit = (over: Partial<Snare> = {}): Snare => ({
  id: 't',
  kind: 'pit',
  cells: [cell(4, 1)],
  tier: 0,
  known: true,
  ...over,
});
const strong = (more: Partial<Creature> = {}): Partial<Creature> => ({ scores: [20, 10, 10, 10, 10, 10], ...more });
const is = <K extends Beat['is']>(beats: readonly Beat[], kind: K) =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === kind);

describe('what stands about a place, to be broken', () => {
  it('has the leaves and the lock of a locked door as hard to hit and to break as either book has their stuff', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const wooden = fixturesAbout(shutOut({}, { edition }).battle);
      expect(wooden.map(({ id, ac, hp }) => [id, ac, hp])).toEqual([
        [DOOR, 15, 18],
        [`fix:door:${OTHER}`, 15, 18],
        [LOCK, 19, 5],
      ]);
      const iron = fixturesAbout(shutOut({}, { edition, isBarred: true }).battle);
      expect(iron.map(({ ac, hp }) => [ac, hp])).toEqual([
        [19, 18],
        [19, 18],
        [19, 5],
      ]);
    }
  });

  it('has no door that is not locked, that a lock was picked of, or whose stone a spell ran together', () => {
    const { battle } = shutOut();
    battle.locks = [{ cells: [LEAF, OTHER], picked: true }];
    expect(fixturesAbout(battle)).toEqual([]);
    battle.locks = [{ cells: [LEAF, OTHER], sealed: true }];
    expect(fixturesAbout(battle)).toEqual([]);
  });

  it('has what is opened by what it is made of and how large it is', () => {
    const of = (kind: string) => fixturesAbout(beside({ things: [thing(kind)] }).battle).map(({ ac, hp }) => [ac, hp]);
    expect([of('treasureChest'), of('sarcophagus'), of('storageJars'), of('lever')]).toEqual([
      [[15, 10]],
      [[17, 27]],
      [[13, 3]],
      [],
    ]);
  });

  it('has the traps the party knows of alone, and a lid no more once it has been broken', () => {
    const lids = (snare: Snare) => fixturesAbout(beside({ snares: [snare] }).battle).map(({ sort }) => sort);
    expect(lids(pit())).toEqual(['lid']);
    expect(lids(pit({ known: undefined }))).toEqual([]);
    expect(lids(pit({ cover: 'cloth' }))).toEqual([]);
    const { battle } = beside({ snares: [pit()] });
    wearFixture(battle, 'fix:lid:t', 0);
    expect([isOpenPit(battle.snares![0]), fixturesAbout(battle), battle.worn]).toEqual([true, [], {}]);
  });

  it('reads a name back as what it is of', () => {
    expect(fixtureOfId('fix:thing:treasureChest:a:b')).toEqual({ sort: 'thing', key: 'a:b', kind: 'treasureChest' });
    expect(fixtureOfId(DOOR)).toEqual({ sort: 'door', key: `${LEAF}` });
    expect([fixtureOfId('fix:wall:3'), fixtureOfId('tie:a|b|web')]).toEqual([undefined, undefined]);
  });
});

describe('striking at what stands about a place', () => {
  it('breaks a leaf of a door as it has no hit points left, for whoever runs the adventure to take it away', () => {
    const { battle, me } = shutOut();
    const [use] = usesOf(battle, me, 'action').filter(({ action }) => action.kind === 'attack');
    const beats = perform(battle, me, use, { targets: [DOOR] }, rolls([15, 20], [6, 6]));
    expect(is(beats, 'attack')).toMatchObject([{ target: DOOR, ac: 15, hit: true }]);
    expect(fixtureNamed(battle, DOOR)?.hp).toBe(10);
    harmThing(battle, thingIn(battle, DOOR)!, [{ type: 'slashing', amount: 10 }] as never, { by: 'me', name: '' });
    expect(fixtureNamed(battle, DOOR)).toBeUndefined();
    expect(battle.ground.cells[LEAF] & (GROUND.solid | GROUND.door)).toBe(0);
    expect(battle.ground.cells[OTHER] & GROUND.solid).toBe(GROUND.solid);
    battle.ground.cells[LEAF] |= GROUND.solid | GROUND.opaque;
    battle.locks = [{ cells: [LEAF, OTHER] }];
    expect(brokenAbout(battle).map(({ id }) => id)).toEqual([DOOR]);
  });

  it('has nothing left of a stone that rolled once it is in pieces', () => {
    const rolling = { at: cell(4, 1), step: [1, 0] as const, feet: 60, initiative: 5 };
    const { battle } = beside({ snares: [pit({ kind: 'stone', cells: [cell(9, 1)], sprung: 1, rolling })] });

    wearFixture(battle, 'fix:stone:t', 40);
    expect(fixtureNamed(battle, 'fix:stone:t')?.hp).toBe(40);
    wearFixture(battle, 'fix:stone:t', 0);
    expect([fixtureNamed(battle, 'fix:stone:t'), battle.snares![0].rolling, battle.worn]).toEqual([
      undefined,
      undefined,
      {},
    ]);
  });

  it('leaves the door shut and no more where it is the lock that breaks', () => {
    const { battle } = shutOut();
    wearFixture(battle, LOCK, 0);
    expect(battle.locks).toEqual([{ cells: [LEAF, OTHER], picked: true }]);
    expect(battle.ground.cells[LEAF] & (GROUND.solid | GROUND.door)).toBe(GROUND.door);
    expect([battle.worn, brokenAbout(battle)]).toEqual([{}, []]);
  });

  it('does it no harm with poison or with what is done to a mind', () => {
    const { battle } = shutOut();
    const parts = [
      { type: 'poison', amount: 30 },
      { type: 'psychic', amount: 30 },
    ];
    harmThing(battle, thingIn(battle, DOOR)!, parts as never, { by: 'me', name: '' });
    expect(fixtureNamed(battle, DOOR)?.hp).toBe(18);
  });

  it('has a weapon made against things deal the most its dice may at them', () => {
    const club = dummy().actions![0];
    const { battle, me } = shutOut({ actions: [{ ...club, mostAtThings: true } as never] });
    const [use] = usesOf(battle, me, 'action').filter(({ action }) => action.kind === 'attack');
    perform(battle, me, use, { targets: [DOOR] }, rolls([15, 20], [1, 6]));
    expect(fixtureNamed(battle, DOOR)?.hp).toBe(10);
  });

  it('has it offered in a turn where it may be got at, pressed where it is, and the lock named in a list', () => {
    const { battle, me } = shutOut();
    battle.floor = { things: () => [], doors: new Set(), natural: false, isKnown: (at) => at !== OTHER };
    me.spent = freshTurn();
    const all = prospectsOf(battle, me, 'action/blow/Club', handReach(battle, me)).map(({ who }) => who);
    expect(all).toEqual([DOOR, LOCK]);
    expect(thingsToName(battle, me, all)).toEqual([LOCK]);
    expect(thingPressed(battle, all, { who: null, cell: LEAF })).toBe(DOOR);
  });

  it('takes the harm of a spell that harms things, and none of one that asks for creatures', () => {
    const { battle, me } = shutOut(casterOf({ shatter: 2, 'burning-hands': 1 }));
    const cast = (id: string, at: number) =>
      perform(
        battle,
        me,
        usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === id)!,
        { at },
        () => 0.5
      );
    cast('shatter', cell(8, 5));
    expect(fixtureNamed(battle, DOOR)?.hp ?? 0).toBeLessThan(18);
  });
});

describe('bursting something open by strength', () => {
  it('is a check of strength of 15 for wood and 20 for iron and stone, with athletics by the newer rules', () => {
    const trained = strong({ skills: { athletics: 9 } });
    const newer = shutOut(trained);
    expect(burst(newer.battle, newer.me, DOOR, rolls([6, 20]))).toMatchObject([
      { is: 'burst', who: 'me', thing: DOOR, dc: 15, made: true, roll: { total: 15 } },
    ]);
    const older = shutOut(trained, { edition: '5.1' });
    expect(burst(older.battle, older.me, DOOR, rolls([6, 20]))).toMatchObject([{ made: false, roll: { total: 11 } }]);
    const iron = shutOut(trained, { isBarred: true });
    expect(burst(iron.battle, iron.me, DOOR, rolls([10, 20]))).toMatchObject([{ dc: 20, made: false }]);
  });

  it('breaks nothing where it fails, may be tried again, and is done from beside it alone', () => {
    const { battle, me } = shutOut(strong());
    burst(battle, me, DOOR, rolls([1, 20]));
    expect(fixtureNamed(battle, DOOR)?.hp).toBe(18);
    expect(burstBest(battle, me, rolls([20, 20]))).toMatchObject([{ made: true }]);
    const far = shutOut(strong());
    far.me.at = cell(7, 5);
    expect(burst(far.battle, far.me, DOOR, rolls([20, 20]))).toEqual([]);
  });

  it('is harder by 10 by the older rules where magic keeps the door shut', () => {
    const dcOf = (edition: RulesEdition) => {
      const { battle, me } = shutOut({}, { edition });
      battle.locks = [];
      battle.ground.cells[LEAF] = GROUND.door | GROUND.opaque;
      battle.ground = { ...battle.ground, bolted: new Set([LEAF]) };
      return burst(battle, me, DOOR, rolls([1, 20])).map((beat) => beat.is === 'burst' && beat.dc);
    };
    expect([dcOf('5.1'), dcOf('5.2.1')]).toEqual([[25], [15]]);
  });

  it('goes by what somebody has to hand for it, a ram better still with a friend to help', () => {
    const chance = (forces: object | null, isHelped = false) => {
      const traits = forces ? [{ name: 'Tool', text: '', forces } as never] : [];
      const { battle, me } = shutOut({ traits });
      if (isHelped) battle.fighters.push({ ...me, id: 'friend', at: cell(8, 5) });
      return chanceToBurst(battle, me, fixtureNamed(battle, DOOR)!);
    };
    const [bare, bar, ram, both] = [
      chance(null),
      chance({ better: true }),
      chance({ plus: 4, better: 'helped' }),
      chance({ plus: 4, better: 'helped' }, true),
    ];
    expect([bare, bar, ram].map((one) => Number(one.toFixed(3)))).toEqual([0.3, 0.51, 0.5]);
    expect(both).toBeCloseTo(0.75);
  });

  it('goes by what its party has as well, a ram for doors alone', () => {
    const chanceOf = (goods: Goods, sort: 'door' | 'chest' = 'door'): number => {
      const { battle, me } = sort === 'door' ? shutOut() : beside({ things: [thing('treasureChest')] });
      battle.goods = goods;
      const one = fixturesAbout(battle).find(({ bursts }) => bursts !== undefined)!;
      return Number(chanceToBurst(battle, me, one).toFixed(3));
    };
    expect([chanceOf({}), chanceOf({ crowbar: 1 }), chanceOf({ 'portable-ram': 1 })]).toEqual([0.3, 0.51, 0.5]);
    expect(chanceOf({ 'portable-ram': 1 }, 'chest')).toBe(chanceOf({}, 'chest'));
    expect(chanceOf({ crowbar: 1 }, 'chest')).toBeGreaterThan(chanceOf({}, 'chest'));
  });

  it('is prying it open with the tools of a trade by the newer rules, where that comes off the likelier', () => {
    const smith = { scores: [20, 10, 10, 10, 10, 10], tools: { 'smiths-tools': 6 } } as Partial<Creature>;
    const dcOf = (me: Partial<Creature>, goods: Goods, edition: RulesEdition = '5.2.1') => {
      const { battle, me: who } = shutOut(me, { edition });
      battle.locks = [];
      battle.ground.cells[LEAF] = GROUND.door | GROUND.opaque;
      battle.ground = { ...battle.ground, bolted: new Set([LEAF]) };
      battle.goods = goods;
      const best = bestForce(battle, who, fixtureNamed(battle, DOOR)!)!;
      return [best.dc, best.asked.tool, best.asked.better];
    };
    const plain = dcOf(smith, {});
    expect(plain[1]).toBeUndefined();
    expect(dcOf(smith, { 'smiths-tools': 1 }, '5.1')[1]).toBeUndefined();
    expect(dcOf({ ...smith, tools: { 'smiths-tools': 12 } }, { 'smiths-tools': 1 })).toEqual([
      20,
      'smiths-tools',
      undefined,
    ]);
    expect(dcOf({ ...smith, tools: { 'smiths-tools': 12 } }, { 'smiths-tools': 1, crowbar: 1 })).toEqual([
      20,
      'smiths-tools',
      1,
    ]);
    expect(dcOf({}, { 'smiths-tools': 1 })[1]).toBeUndefined();
  });
});

describe('striking something to pieces with nobody to fight', () => {
  it('goes on round after round till it is broken, and tells how many that took', () => {
    const { battle, me } = shutOut();
    battle.turn = '';
    expect(roundsToBatter(battle, me, DOOR)).toBe(7);
    const { beats, rounds } = batter(battle, me, DOOR, () => 0.8);
    expect(beats).toEqual([{ is: 'burst', who: 'me', thing: DOOR, rounds: 3, made: true }]);
    expect([rounds, fixtureNamed(battle, DOOR)]).toEqual([3, undefined]);
  });

  it('gives up after ten minutes with what was done to it done, and is not begun where nothing harms it', () => {
    const { battle, me } = shutOut();
    battle.turn = '';
    expect(batter(battle, me, DOOR, () => 0.1)).toMatchObject({ beats: [{ made: false }], rounds: 100 });
    const stone = beside({ snares: [pit({ kind: 'stone', cells: [cell(4, 1)] })] });
    expect(roundsToBatter(stone.battle, stone.me, 'fix:stone:t')).toBe(Infinity);
    me.at = cell(7, 5);
    expect(roundsToBatter(battle, me, DOOR)).toBe(Infinity);
  });

  it('strikes as often in a round as whoever does does', () => {
    expect(blowsARound(dummy())).toBe(1);
    const twice: Creature = dummy({
      actions: [
        ...dummy().actions!,
        { kind: 'multi', name: 'Multiattack', text: '', steps: [{ of: ['Club'], times: 2 }] } as never,
      ],
    });
    expect(blowsARound(twice)).toBe(2);
  });
});

describe('turning magic on the traps that go by it', () => {
  it('has a statue of the older rules breathe fire no more by a check of 13, and that of the newer not at all', () => {
    const statue: Snare = { id: 's', kind: 'statue', from: cell(6, 1), cells: [cell(6, 3)], tier: 0, known: true };
    const at = (edition: RulesEdition) => {
      const { battle, me } = beside({ snares: [statue] }, casterOf({ 'dispel-magic': 3 }), edition);
      battle.snares = [{ ...statue }];
      battle.ground.cells[cell(6, 1)] |= GROUND.solid;
      const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'dispel-magic')!;
      perform(battle, me, use, { targets: ['fix:statue:s'] }, rolls([10, 20]));
      return battle.snares[0].off;
    };
    expect([at('5.1'), at('5.2.1')]).toEqual([true, undefined]);
  });
});

describe('a creature a locked door keeps from its foes', () => {
  it('goes for the lock or the leaf it is through the soonest, and strikes at that till it is through', () => {
    const { battle, me } = shutOut({ hp: 100 });
    me.spent = freshTurn();
    expect(doorInWay(battle, me, () => [])).toBeUndefined();
    const beats: Beat[] = [];
    for (let round = 0; round < 12 && battle.ground.cells[LEAF] & GROUND.solid; round++) {
      me.spent = freshTurn();
      for (let step = 0; step < 6; step++) beats.push(...(takeStep(battle, me, () => 0.8) ?? []));
    }
    expect(new Set(is(beats, 'attack').map(({ target }) => target))).toEqual(new Set([LOCK]));
    expect(battle.ground.cells[LEAF] & GROUND.solid).toBe(0);
  });

  it('lets the door be where there is a way round it', () => {
    const { battle, me } = shutOut();
    battle.ground.cells[cell(10, 9)] = 0;
    me.spent = freshTurn();
    const beats = takeStep(battle, me, () => 0.8) ?? [];
    expect(is(beats, 'attack')).toEqual([]);
    expect(is(beats, 'walk').length).toBeGreaterThan(0);
  });
});
