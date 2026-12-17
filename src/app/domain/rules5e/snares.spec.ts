import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { type Creature, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import {
  calledSnare,
  disarm,
  groundAfter,
  isSet,
  type Snare,
  SNARE_KINDS,
  snareCalled,
  spotSnares,
  spring,
  tierOf,
  wouldNotice,
} from '@axe/domain/rules5e/snares';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, seededDraw } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const told = <K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

/** The cell of a column of the second row, of twenty columns. */
const at = (col: number): number => 20 + col;
const along = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, by) => at(from + by));
const snare = (over: Partial<Snare> = {}): Snare => ({ id: 't', kind: 'pit', cells: [at(4)], tier: 0, ...over });

function alone(one: Snare, over: Partial<Creature> = {}, edition: Battle['edition'] = '5.2.1'): Battle {
  const battle = battleOf([['a', dummy(over), 1, 1]], { edition });
  battle.snares = [one];
  return battle;
}

describe('a trap stepped on', () => {
  it('drops whoever steps on its lid to the bottom, where they lie and their walk ends', () => {
    const battle = alone(snare());
    const who = fighterIn(battle, 'a');
    const beats = walk(battle, who, along(1, 7), 30, rolls([4, 6]));
    expect(told(beats, 'walk').map(({ way }) => way)).toEqual([along(1, 4)]);
    expect(told(beats, 'hurt')).toMatchObject([{ who: 'a', amount: 4, name: 'snare-pit' }]);
    expect(hasCondition(who, 'prone')).toBe(true);
    expect(who.at).toBe(at(4));
    expect(groundIs(battle.ground, at(4), GROUND.gap)).toBe(true);
  });

  it('leaves one who falls on their feet again while no fight is on', () => {
    const battle = alone(snare());
    battle.turn = '';
    walk(battle, fighterIn(battle, 'a'), along(1, 7), 30, rolls([4, 6]));
    expect(hasCondition(fighterIn(battle, 'a'), 'prone')).toBe(false);
  });

  it('is stepped over by those who live there, and flown over', () => {
    const battle = battleOf([
      ['foe', dummy(), 1, 1],
      ['a', dummy({ speed: { walk: 30, fly: 30 } }), 1, 3],
    ]);
    battle.snares = [snare({ cells: [at(4), 64] })];
    const beats = [
      ...walk(battle, fighterIn(battle, 'foe'), along(1, 7), 30, rolls()),
      ...walk(battle, fighterIn(battle, 'a'), [61, 62, 63, 64, 65], 30, rolls()),
    ];
    expect(told(beats, 'sprung')).toEqual([]);
  });

  it('is walked round by the party once they know of it, and by nobody once the floor is open', () => {
    const wall = Array.from({ length: 20 }, (_, row) => row * 20 + 4).filter((cell) => cell !== at(4));
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 1, 3],
    ]);
    for (const cell of wall) battle.ground.cells[cell] |= GROUND.solid;
    const trap = snare();
    battle.snares = [trap];
    const feetPast = (id: string): number => reachFor(battle, fighterIn(battle, id), 200, 0).feet[at(6)];
    expect([feetPast('a'), feetPast('foe')]).toEqual([25, 25]);
    trap.known = true;
    expect([feetPast('a'), feetPast('foe')]).toEqual([Infinity, 25]);
    trap.sprung = 1;
    battle.ground = groundAfter(battle.ground, [trap]);
    expect([feetPast('a'), feetPast('foe')]).toEqual([Infinity, Infinity]);
  });

  it('holds one under a net, with what it takes to get out of it', () => {
    const battle = alone(snare({ kind: 'net', tier: 1 }));
    const who = fighterIn(battle, 'a');
    const beats = walk(battle, who, along(1, 7), 30, rolls([2, 20]));
    expect(told(beats, 'save')).toMatchObject([{ ability: 'dex', dc: 12, made: false }]);
    expect(who.effects).toMatchObject([{ condition: 'restrained', escape: 12, from: 'a' }]);
    expect(who.at).toBe(at(4));
  });

  it('goes on being walked on by one who gets clear of it', () => {
    const battle = alone(snare({ kind: 'net' }));
    walk(battle, fighterIn(battle, 'a'), along(1, 7), 30, rolls([19, 20]));
    expect(fighterIn(battle, 'a').at).toBe(at(7));
  });

  it('brings a ceiling down on everybody under it, foes with them, and leaves the going slow', () => {
    const battle = battleOf([
      ['a', dummy(), 3, 1],
      ['foe', dummy(), 5, 1],
      ['foe2', dummy(), 9, 1],
    ]);
    battle.snares = [snare({ kind: 'roof', over: along(4, 5) })];
    const beats = walk(battle, fighterIn(battle, 'a'), along(3, 4), 30, rolls([5, 10], [5, 10], [2, 20], [19, 20]));
    expect(told(beats, 'hurt').map(({ who, amount }) => [who, amount])).toEqual([
      ['a', 10],
      ['foe', 5],
    ]);
    expect(groundIs(battle.ground, at(5), GROUND.rough)).toBe(true);
  });

  it('breathes fire from the statue over whoever is before it, again in the next turn', () => {
    const battle = battleOf([
      ['a', dummy({ hp: 90 }), 5, 1],
      ['b', dummy({ hp: 90 }), 3, 1],
      ['c', dummy({ hp: 90 }), 12, 1],
    ]);
    battle.ground.cells[at(1)] |= GROUND.solid;
    const statue = snare({ kind: 'statue', from: at(1) });
    battle.snares = [statue];
    const who = fighterIn(battle, 'a');
    const stepOn = (): string[] => {
      delete statue.known;
      return told(walk(battle, who, [at(5), at(4)], 30, rolls()), 'hurt').map((one) => one.who);
    };
    expect(stepOn().sort()).toEqual(['a', 'b']);
    who.at = at(5);
    expect(stepOn()).toEqual([]);
    battle.round++;
    who.at = at(5);
    expect(stepOn()).toHaveLength(2);
  });

  it('runs out of darts after three goes, and after one by the older rules', () => {
    const left = RULES_EDITIONS.map((edition) => {
      const battle = alone(snare({ kind: 'darts' }), { hp: 900 }, edition);
      const who = fighterIn(battle, 'a');
      let goes = 0;
      for (; battle.round < 9; battle.round++) {
        delete battle.snares![0].known;
        who.at = at(3);
        goes += told(walk(battle, who, [at(3), at(4)], 30, rolls()), 'sprung').length;
      }
      expect(isSet(edition, battle.snares![0])).toBe(false);
      return [edition, goes];
    });
    expect(Object.fromEntries(left)).toEqual({ '5.1': 1, '5.2.1': 3 });
  });

  it('shoots each dart of the older rules at anybody by the plate, by what it takes to hit them', () => {
    const battle = battleOf(
      [
        ['a', dummy({ hp: 200 }), 3, 1],
        ['far', dummy(), 9, 1],
      ],
      { edition: '5.1' }
    );
    battle.snares = [snare({ kind: 'darts' })];
    const beats = walk(battle, fighterIn(battle, 'a'), along(3, 4), 30, rolls([1, 2], [4, 20], [1, 4], [3, 20]));
    const shots = told(beats, 'attack');
    expect(shots).toHaveLength(4);
    expect(new Set(shots.map(({ target }) => target))).toEqual(new Set(['a']));
    expect(shots[0]).toMatchObject({ ac: 12, hit: true, roll: { total: 12 } });
    expect(told(beats, 'save')[0]).toMatchObject({ ability: 'con', dc: 15, made: false });
  });

  it('pricks whoever opens the lock it is in, who is sick for an hour', () => {
    const battle = alone(snare({ kind: 'needle', cells: [] }));
    battle.turn = '';
    const who = fighterIn(battle, 'a');
    const beats = spring(battle, battle.snares![0], who, rolls([7, 10], [3, 20]));
    expect(told(beats, 'hurt')).toMatchObject([{ amount: 7, name: 'snare-needle' }]);
    expect(who.effects).toMatchObject([{ condition: 'poisoned', until: 'hour', turns: 600, from: 'a' }]);
  });

  it('deals with everybody by every kind, edition and level without a hitch', () => {
    for (const edition of RULES_EDITIONS)
      for (const kind of SNARE_KINDS)
        for (let tier = 0; tier < 4; tier++) {
          const battle = alone(
            snare({ kind, tier, from: at(1), cells: kind === 'needle' ? [] : [at(4)] }),
            {},
            edition
          );
          const beats = spring(battle, battle.snares![0], fighterIn(battle, 'a'), seededDraw(tier + 1));
          expect(beats[0], `${edition} ${kind} ${tier}`).toMatchObject({ is: 'sprung', name: calledSnare(kind) });
          expect(battle.fighters).toHaveLength(1);
        }
  });
});

describe('a trap nobody has stepped on', () => {
  it('is noticed by eyes sharp enough for it', () => {
    const eyes = (passivePerception: number) => fighterIn(alone(snare(), { passivePerception }), 'a');
    expect([14, 15].map((sharp) => wouldNotice('5.2.1', snare(), eyes(sharp)))).toEqual([false, true]);
    expect(wouldNotice('5.1', snare({ kind: 'needle' }), eyes(19))).toBe(false);
    expect(wouldNotice('5.2.1', snare({ kind: 'net' }), eyes(11))).toBe(true);
  });

  it('is looked for by whoever is by it, all by the one roll, and the better where they go quietly', () => {
    const trap = snare({ cells: [at(8)], look: [11, 12] });
    const sees = (col: number, over: Partial<Creature> = {}, hidden?: number, edition: Battle['edition'] = '5.2.1') => {
      const battle = alone({ ...trap }, { passivePerception: 13, ...over }, edition);
      const who = fighterIn(battle, 'a');
      [who.at, who.hidden] = [at(col), hidden];
      return spotSnares(battle).length > 0;
    };
    expect([sees(6), sees(6, { passivePerception: 14 }), sees(5, { passivePerception: 14 })]).toEqual([
      false,
      true,
      false,
    ]);
    expect([sees(6, {}, 18), sees(6, {}, 18, '5.1')]).toEqual([true, false]);
    expect(sees(2, { passivePerception: 15 })).toBe(true);
  });

  it('stops whoever notices it on their way before they step on it, and is told of once', () => {
    const battle = alone(snare({ cells: [at(8)] }), { passivePerception: 15 });
    const who = fighterIn(battle, 'a');
    const beats = walk(battle, who, along(1, 10), 60, rolls());
    expect(told(beats, 'spotted')).toEqual([{ is: 'spotted', who: 'a', name: 'snare-pit', cells: [at(8)] }]);
    expect(told(beats, 'walk').map(({ way }) => way)).toEqual([along(1, 2), along(2, 7)]);
    expect(told(beats, 'sprung')).toEqual([]);
    expect(told(walk(battle, who, [at(7), at(6)], 60, rolls()), 'spotted')).toEqual([]);
  });

  it('keeps the party from stepping on it once it has gone off before their eyes', () => {
    const battle = alone(snare({ kind: 'darts' }), { hp: 900 });
    const who = fighterIn(battle, 'a');
    walk(battle, who, along(3, 4), 30, rolls());
    who.at = at(3);
    battle.round++;
    expect(told(walk(battle, who, along(3, 4), 30, rolls()), 'sprung')).toEqual([]);
    expect(who.at).toBe(at(3));
  });

  it('is noticed by none of those who live there, and by nobody who is down', () => {
    const battle = battleOf([
      ['foe', dummy({ passivePerception: 30 }), 1, 1],
      ['a', dummy({ passivePerception: 30 }), 1, 3],
    ]);
    battle.snares = [snare()];
    fighterIn(battle, 'a').hp = 0;
    expect(spotSnares(battle)).toEqual([]);
    fighterIn(battle, 'a').hp = 1;
    expect(spotSnares(battle)).toHaveLength(1);
  });

  it('is seen to without a roll where the rules ask none', () => {
    const battle = alone(snare({ known: true }));
    const [trap] = battle.snares!;
    expect(disarm(battle, trap, fighterIn(battle, 'a'), rolls())).toEqual([
      { is: 'disarm', who: 'a', name: 'snare-pit', made: true },
    ]);
    expect(isSet('5.2.1', trap)).toBe(false);
    expect(told(walk(battle, fighterIn(battle, 'a'), along(1, 5), 30, rolls()), 'sprung')).toEqual([]);
  });

  it('is seen to by a nimble hand where they ask one, and goes off at a clumsy one', () => {
    const tryIt = (over: Partial<Creature>, ...faces: (readonly [number, number])[]) => {
      const battle = alone(snare({ kind: 'net' }), over, '5.1');
      const beats = disarm(battle, battle.snares![0], fighterIn(battle, 'a'), rolls(...faces));
      return { beats, isStillSet: isSet('5.1', battle.snares![0]) };
    };
    const nimble = tryIt({ skills: { 'sleight-of-hand': 7 } }, [8, 20]);
    expect(nimble.beats).toMatchObject([{ is: 'disarm', dc: 15, roll: { total: 15 }, made: true }]);
    expect(nimble.isStillSet).toBe(false);
    const clumsy = tryIt({}, [18, 20], [14, 20]);
    expect(clumsy.beats[0]).toMatchObject({ roll: { mode: 'disadvantage', total: 14 }, made: false });
    expect(clumsy.beats[1]).toMatchObject({ is: 'sprung', name: 'snare-net' });
  });

  it('strikes as hard as the level it was set for', () => {
    expect([1, 4, 5, 10, 11, 16, 17, 20].map(tierOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('goes by a name no action has', () => {
    expect(SNARE_KINDS.map((kind) => snareCalled(calledSnare(kind)))).toEqual([...SNARE_KINDS]);
    expect([snareCalled('net'), snareCalled('Net')]).toEqual([null, null]);
  });
});
