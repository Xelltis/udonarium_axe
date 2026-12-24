import { type Battle, type Beat, type Fighter, freshTurn, type StandingSpell } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Aim, Use } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { coverFrom } from '@axe/domain/rules5e/cover';
import { cellsToPutAt, doByHand, handReach, handUsesOf, prospectsOf, takenBy } from '@axe/domain/rules5e/hand';
import { carryChoiceOf } from '@axe/domain/rules5e/hand-carry';
import { handIdOf, handSpaceOf, heldByHandOf } from '@axe/domain/rules5e/made-hands';
import { bestOfHand } from '@axe/domain/rules5e/made-hands-worth';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter } from '@axe/domain/rules5e/snares';
import { breakLoose, perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const HAND = 'arcane-hand';

/** A caster of the spell, a friend of it by its side, and two foes, the nearer thirty feet off. */
function room(edition: RulesEdition, foe: Partial<Creature> = {}, caster: Partial<Creature> = {}): Battle {
  return battleOf(
    [
      ['a', casterOf({ [HAND]: 5 }, { hp: 60, ...caster }), 3, 10],
      ['b', dummy({ hp: 60 }), 3, 12],
      ['foe', dummy({ hp: 90, ...foe }), 9, 10],
      ['foe2', dummy({ hp: 90 }), 15, 10],
    ],
    { edition }
  );
}

const waysOf = (battle: Battle, as: 'action' | 'bonus', who = 'a'): (string | undefined)[] =>
  usesOf(battle, fighterIn(battle, who), as)
    .filter(({ cast }) => cast?.spell.id === HAND)
    .map(({ cast }) => cast?.way);

function useOf(battle: Battle, way: string, as: 'action' | 'bonus', who = 'a'): Use {
  const use = usesOf(battle, fighterIn(battle, who), as).find(
    ({ cast }) => cast?.spell.id === HAND && cast.way === way
  );
  if (!use) throw new Error(`no ${way}`);
  return use;
}

/** Has one cast the spell the way named. */
function cast(battle: Battle, way: string, aim: Aim, dice: [number, number][] = [], who = 'a'): Beat[] {
  battle.turn = who;
  fighterIn(battle, who).spent = freshTurn();
  return perform(battle, fighterIn(battle, who), useOf(battle, way, 'action', who), aim, rolls(...dice));
}

/** Has one tell the hand to do something, on its next turn. */
function tell(battle: Battle, way: string, aim: Aim, dice: [number, number][] = [], who = 'a'): Beat[] {
  battle.round++;
  battle.turn = who;
  fighterIn(battle, who).spent = freshTurn();
  return perform(battle, fighterIn(battle, who), useOf(battle, way, 'bonus', who), aim, rolls(...dice));
}

const theHand = (battle: Battle): StandingSpell => {
  const [hand] = battle.standing.filter((one) => one.hand);
  if (!hand) throw new Error('no hand');
  return hand;
};
const offHand = (battle: Battle, who: Fighter): number =>
  feetBetween(battle.ground.grid, handSpaceOf(theHand(battle)), who);
/** A roll of a d20, or two where it is rolled twice, and dice of eight after it. */
const d20 = (...faces: number[]): [number, number][] => faces.map((face) => [face, 20]);
const d8 = (count: number, face: number): [number, number][] => Array.from({ length: count }, () => [face, 8]);
const d6 = (count: number, face: number): [number, number][] => Array.from({ length: count }, () => [face, 6]);
const isHeld = (battle: Battle, who = 'foe'): boolean => heldByHandOf(battle, 'a').some(({ id }) => id === who);
const at = (battle: Battle, who = 'foe'): number => fighterIn(battle, who).at;

/** Whether the hand of the caster may be sent to do something to the nearer foe as it is cast. */
function handUseReaches(battle: Battle, way: string): boolean {
  const a = fighterIn(battle, 'a');
  const { key } = handUsesOf(battle, a).find((one) => one.way === way) ?? expect.fail(`no ${way}`);
  return prospectsOf(battle, a, key, { ...handReach(battle, a), cells: [] }).some(({ who }) => who === 'foe');
}

/** Has the hand take hold of the nearer foe, the test of it lost. */
function grip(battle: Battle): Beat[] {
  const lost = battle.edition === '5.1' ? d20(18, 18, 2) : d20(2);
  return cast(battle, 'grip', { targets: ['foe'] }, lost);
}

describe('a hand a spell makes', () => {
  it.each(BOOKS)('strikes beside whom it is sent to, however far that is from its caster (%s)', (edition) => {
    const battle = room(edition);
    const count = edition === '5.1' ? 4 : 5;
    const beats = cast(battle, 'fist', { targets: ['foe2'] }, [...d20(15), ...d8(count, 4)]);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', target: 'foe2', hit: true, far: false }));
    expect(dealtTo(beats, 'foe2')).toEqual({ force: 4 * count });
    expect(offHand(battle, fighterIn(battle, 'foe2'))).toBe(5);
    expect(theHand(battle)).toMatchObject({ from: 'a', held: true, hand: { hp: 60 } });
    expect(footprintOf(battle.ground.grid, handSpaceOf(theHand(battle)))).toHaveLength(4);
    expect(battle.standing).toHaveLength(1);
  });

  it.each(BOOKS)(
    'is told what to do with the bonus action of each later turn, and not of the one it is made on (%s)',
    (edition) => {
      const battle = room(edition);
      cast(battle, 'fist', { targets: ['foe'] });
      expect(waysOf(battle, 'bonus')).toEqual([]);
      const hand = theHand(battle);
      const beats = tell(battle, 'fist', { targets: ['foe2'] }, [...d20(15), ...d8(6, 4)]);
      expect(dealtTo(beats, 'foe2')).toEqual({ force: edition === '5.1' ? 16 : 20 });
      expect(theHand(battle)).toBe(hand);
      expect(battle.standing).toHaveLength(1);
      expect(fighterIn(battle, 'a').spent).toMatchObject({ bonus: true });
      expect(waysOf(battle, 'bonus')).toEqual([]);
      expect(waysOf(battle, 'action').slice(0, 4)).toEqual(['fist', 'push', 'grip', 'guard']);
    }
  );

  it('strikes the harder from a higher slot, as long as it is there', () => {
    const battle = room('5.1');
    const a = fighterIn(battle, 'a');
    const high = usesOf(battle, a, 'action').find(({ cast: by }) => by?.way === 'fist' && by.level === 7)!;
    perform(battle, a, high, { targets: ['foe'] }, rolls(...d20(15), ...d8(8, 2)));
    expect(fighterIn(battle, 'foe').hp).toBe(90 - 16);
    expect(dealtTo(tell(battle, 'fist', { targets: ['foe'] }, [...d20(15), ...d8(8, 3)]), 'foe')).toEqual({
      force: 24,
    });
  });

  it('comes to a side of whom it is sent to that nobody is standing on, where there is one', () => {
    const battle = room('5.2.1');
    cast(battle, 'fist', { targets: ['foe'] });
    [fighterIn(battle, 'b').at, fighterIn(battle, 'foe').at] = [cell(14, 10), cell(14, 9)];
    tell(battle, 'fist', { targets: ['foe2'] }, d20(15));
    expect(['b', 'foe', 'foe2'].map((who) => offHand(battle, fighterIn(battle, who)) > 0)).toEqual([true, true, true]);
    expect(offHand(battle, fighterIn(battle, 'foe2'))).toBe(5);
  });

  it('goes sixty feet at the most each time', () => {
    const battle = room('5.2.1');
    cast(battle, 'fist', { targets: ['foe'] });
    const foe2 = fighterIn(battle, 'foe2');
    theHand(battle).at = cell(0, 0);
    foe2.at = cell(15, 1);
    battle.round++;
    fighterIn(battle, 'a').spent = freshTurn();
    const use = useOf(battle, 'fist', 'bonus');
    expect(perform(battle, fighterIn(battle, 'a'), use, { targets: ['foe2'] }, rolls(...d20(15)))).toEqual([
      expect.objectContaining({ is: 'use' }),
    ]);
    foe2.at = cell(14, 1);
    fighterIn(battle, 'a').spent = freshTurn();
    perform(battle, fighterIn(battle, 'a'), useOf(battle, 'fist', 'bonus'), { targets: ['foe2'] }, rolls(...d20(15)));
    expect(foe2.hp).toBeLessThan(90);
  });

  it('goes where its caster does not see it, as far as it flies from where that one does', () => {
    const battle = room('5.1');
    const foe = fighterIn(battle, 'foe');
    battle.ground = {
      ...battle.ground,
      cells: battle.ground.cells.map((made, nth) =>
        nth % COLS === 7 && nth !== cell(7, 3) && nth !== cell(7, 4) ? 3 : made
      ),
    };
    const reaches = (): boolean =>
      prospectsOf(battle, a, key, { ...handReach(battle, a), cells: [] }).some(({ who }) => who === 'foe');
    const a = fighterIn(battle, 'a');
    const key = handUsesOf(battle, a).find(({ way }) => way === 'fist')!.key;
    expect(reaches()).toBe(true);
    foe.at = cell(9, 19);
    expect(reaches()).toBe(false);
  });

  it('comes to be a hundred and twenty feet off at the most, and flies on from there', () => {
    const reaches = (col: number): boolean => {
      const battle = room('5.2.1');
      battle.ground = openGround(60, COLS);
      for (const one of battle.fighters) one.at = (one.id === 'foe' ? col : 3) + 60 * (one.id === 'foe2' ? 14 : 10);
      return handUseReaches(battle, 'fist');
    };
    expect([reaches(3 + 24 + 2 + 12), reaches(3 + 24 + 2 + 13)]).toEqual([true, false]);
  });

  it('comes to be where its caster sees, and flies from there into the dark', () => {
    const reaches = (col: number, senses?: Creature['senses']): boolean => {
      const battle = room('5.2.1', {}, senses ? { senses } : {});
      battle.ground.cells.forEach((_, nth) => (battle.ground.cells[nth] = nth % COLS > 3 ? GROUND.dark : 0));
      fighterIn(battle, 'foe').at = cell(col, 10);
      return handUseReaches(battle, 'fist');
    };
    expect([reaches(17), reaches(18), reaches(18, { darkvision: 120 })]).toEqual([true, false, true]);
  });

  it('comes beside whom it is sent to where nobody else is, wherever there is such room', () => {
    const battle = room('5.2.1');
    fighterIn(battle, 'b').at = cell(8, 10);
    cast(battle, 'fist', { targets: ['foe'] });
    expect(offHand(battle, fighterIn(battle, 'b'))).toBeGreaterThan(0);
    expect(offHand(battle, fighterIn(battle, 'foe'))).toBe(5);
  });

  it('has as many hit points as its caster has at the most, however few that one has left', () => {
    const battle = room('5.2.1');
    fighterIn(battle, 'a').hp = 7;
    cast(battle, 'fist', { targets: ['foe'] });
    expect(theHand(battle).hand).toMatchObject({ hp: 60 });
  });

  it('gets to nobody a shell of force is about', () => {
    const battle = room('5.2.1');
    battle.fighters[1].creature = casterOf({ 'resilient-sphere': 4 });
    battle.turn = 'b';
    const b = fighterIn(battle, 'b');
    const [sphere] = usesOf(battle, b, 'action').filter((use) => use.cast);
    perform(battle, b, sphere, { targets: ['foe'] }, rolls(...d20(1)));
    battle.turn = 'a';
    expect(handUseReaches(battle, 'fist')).toBe(false);
    cast(battle, 'fist', { targets: ['foe'] });
    expect(battle.standing.some((one) => one.hand)).toBe(false);
  });

  it('is no hand any more as it comes to no hit points, and the spell is over', () => {
    const battle = room('5.2.1');
    cast(battle, 'fist', { targets: ['foe'] });
    const foe = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    const club = usesOf(battle, foe, 'action').find(({ action }) => action.name === 'Club')!;
    const aim: Aim = { targets: [handIdOf('a')] };
    const missed = perform(battle, foe, club, aim, rolls(...d20(15), ...d6(1, 6)));
    expect(missed).toContainEqual(expect.objectContaining({ is: 'attack', target: 'hand:a', ac: 20, hit: false }));
    foe.spent = freshTurn();
    perform(battle, foe, club, aim, rolls(...d20(16), ...d6(1, 6)));
    expect(theHand(battle).hand).toMatchObject({ hp: 52 });
    theHand(battle).hand!.hp = 8;
    foe.spent = freshTurn();
    perform(battle, foe, club, aim, rolls(...d20(16), ...d6(1, 6)));
    expect(battle.standing).toEqual([]);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });

  it.each([
    ['at the level it was cast at', 5, true],
    ['at a lower, where the check of its caster is not made', 3, false],
  ])('is dispelled %s', (_, slot, ends) => {
    const battle = room('5.2.1');
    cast(battle, 'fist', { targets: ['foe'] });
    battle.fighters[3].creature = casterOf({ 'dispel-magic': slot });
    battle.turn = 'foe2';
    const foe = fighterIn(battle, 'foe2');
    const { key } = handUsesOf(battle, foe).find(({ name }) => name === 'dispel-magic')!;
    expect(prospectsOf(battle, foe, key, handReach(battle, foe)).map(({ who }) => who)).toContain('hand:a');
    doByHand(battle, foe, { key, targets: ['hand:a'] }, rolls(...d20(5)));
    expect(battle.standing).toHaveLength(ends ? 0 : 1);
  });

  it.each([
    ['all of it', 12],
    ['the half of it', 13],
  ])('is there no more where magic is kept off %s', (_, row) => {
    const battle = room('5.2.1');
    grip(battle);
    theHand(battle).at = cell(7, 10);
    battle.fighters[1].creature = casterOf({ 'antimagic-field': 8 });
    battle.fighters[1].at = cell(8, row);
    battle.turn = 'b';
    const b = fighterIn(battle, 'b');
    perform(
      battle,
      b,
      usesOf(battle, b, 'action').find(({ cast: by }) => by)!,
      {},
      rolls()
    );
    expect(isHeld(battle)).toBe(false);
  });
});

describe('what a hand pushes', () => {
  it('goes the way it is pushed as its strength is less than the hand’s, the hand along with it (5.1)', () => {
    const battle = room('5.1');
    const beats = cast(battle, 'push', { targets: ['foe'], at: cell(9, 14) }, d20(3, 9, 16));
    expect(beats).toContainEqual(
      expect.objectContaining({
        is: 'save',
        who: 'foe',
        made: false,
        contest: { by: 'a', roll: expect.objectContaining({ faces: [3, 9], mode: 'advantage', bonus: 8, total: 17 }) },
      })
    );
    expect(at(battle)).toBe(cell(9, 14));
    expect(offHand(battle, fighterIn(battle, 'foe'))).toBe(5);
  });

  it.each([
    ['medium', 'advantage'],
    ['large', 'plain'],
  ] as const)('is the harder to hold for one no larger than a man: %s', (size, mode) => {
    const battle = room('5.1', { size });
    const beats = cast(battle, 'push', { targets: ['foe'], at: cell(9, 14) });
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ contest: { roll: { mode } } });
  });

  it('goes nowhere as its strength is as great', () => {
    const battle = room('5.1');
    cast(battle, 'push', { targets: ['foe'], at: cell(9, 14) }, d20(3, 9, 17));
    expect(at(battle)).toBe(cell(9, 10));
  });

  it('goes up as well, and falls from there (5.1)', () => {
    const battle = room('5.1');
    const beats = cast(battle, 'push', { targets: ['foe'], at: cell(9, 10), up: 20 }, [...d20(18, 18, 2), ...d6(2, 5)]);
    expect(beats).toContainEqual({ is: 'fall', who: 'foe', feet: 20 });
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 10 });
  });

  it('goes only along the ground by the newer rules, where it fails a save of strength', () => {
    const battle = room('5.2.1');
    const lifted = cast(battle, 'push', { targets: ['foe'], at: cell(9, 10), up: 20 }, d20(2));
    expect(lifted.some((beat) => beat.is === 'fall')).toBe(false);
    const beats = tell(battle, 'push', { targets: ['foe'], at: cell(13, 10) }, d20(12));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', ability: 'str', dc: 13, made: false }));
    expect(at(battle)).toBe(cell(13, 10));
    tell(battle, 'push', { targets: ['foe'], at: cell(9, 10) }, d20(13));
    expect(at(battle)).toBe(cell(13, 10));
  });

  it.each(BOOKS)(
    'goes no farther than five feet and five more for each point of its caster’s modifier (%s)',
    (edition) => {
      const battle = room(edition);
      const lost = edition === '5.1' ? d20(18, 18, 2) : d20(2);
      cast(battle, 'push', { targets: ['foe'], at: cell(9, 15) }, lost);
      expect(at(battle)).toBe(cell(9, 10));
      tell(battle, 'push', { targets: ['foe'], at: cell(9, 14) }, lost);
      expect(at(battle)).toBe(cell(9, 14));
    }
  );

  it('is of its caster’s own side too, which does not hold against it', () => {
    const battle = room('5.2.1');
    const beats = cast(battle, 'push', { targets: ['b'], at: cell(3, 16) }, d20(20));
    expect(beats.some((beat) => beat.is === 'save')).toBe(false);
    expect(at(battle, 'b')).toBe(cell(3, 16));
  });

  it('is no larger than huge by the newer rules', () => {
    const reachesIt = (edition: RulesEdition): boolean => {
      const battle = room(edition, { size: 'gargantuan' });
      const a = fighterIn(battle, 'a');
      const { key } = handUsesOf(battle, a).find(({ way }) => way === 'push')!;
      return prospectsOf(battle, a, key, handReach(battle, a)).some(({ who }) => who === 'foe');
    };
    expect(BOOKS.map(reachesIt)).toEqual([true, false]);
  });

  it('is told where to go by hand: straight away, or up where it may be', () => {
    const choices = BOOKS.map((edition) => {
      const battle = room(edition);
      const a = fighterIn(battle, 'a');
      const use = handUsesOf(battle, a).find(({ way }) => way === 'push')!;
      expect(use).toMatchObject({ asks: 'anyone', most: 1, carries: { feet: 20, lifts: true } });
      const choice = carryChoiceOf(battle, a, use, 'foe')!;
      expect(choice.cells).toEqual(expect.arrayContaining([cell(9, 14), cell(13, 14), cell(5, 10)]));
      expect(choice.cells).not.toContain(cell(9, 15));
      return [choice.cells.includes(cell(9, 10)), choice.liftAt(cell(9, 10))];
    });
    expect(choices).toEqual([
      [true, 20],
      [false, 0],
    ]);
  });
});

describe('what a hand takes hold of', () => {
  it('is held by the strength of the hand, and gets out by a test against it (5.1)', () => {
    const battle = room('5.1');
    grip(battle);
    expect(isHeld(battle)).toBe(true);
    const foe = fighterIn(battle, 'foe');
    const kept = breakLoose(battle, foe, rolls(...d20(10, 4, 18)));
    expect(kept).toMatchObject([
      { is: 'save', who: 'foe', made: false, contest: { by: 'a', roll: { bonus: 8, mode: 'advantage', total: 18 } } },
    ]);
    breakLoose(battle, foe, rolls(...d20(10, 4, 19)));
    expect(isHeld(battle)).toBe(false);
  });

  it('is held against the difficulty of its caster’s spells, which it gets out of so too (5.2.1)', () => {
    const battle = room('5.2.1');
    const beats = grip(battle);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', ability: 'dex', dc: 13, made: false }));
    expect(isHeld(battle)).toBe(true);
    const foe = fighterIn(battle, 'foe');
    expect(breakLoose(battle, foe, rolls(...d20(12)))).toMatchObject([{ dc: 13, made: false }]);
    breakLoose(battle, foe, rolls(...d20(13)));
    expect(isHeld(battle)).toBe(false);
  });

  it.each([
    ['5.1', 'huge', true],
    ['5.1', 'gargantuan', false],
    ['5.2.1', 'huge', true],
    ['5.2.1', 'gargantuan', false],
  ] as const)('is huge at the most (%s, %s)', (edition, size, may) => {
    const battle = room(edition, { size });
    fighterIn(battle, 'foe2').at = cell(18, 18);
    grip(battle);
    expect(isHeld(battle)).toBe(may);
  });

  it.each(BOOKS)(
    'is crushed with a bonus action while it is held, on the turn it is taken hold of as well (%s)',
    (edition) => {
      const battle = room(edition);
      grip(battle);
      const a = fighterIn(battle, 'a');
      expect(waysOf(battle, 'bonus')).toEqual(['crush']);
      expect(handUsesOf(battle, a).find(({ way }) => way === 'crush')).toMatchObject({ asks: 'nothing' });
      const beats = perform(battle, a, useOf(battle, 'crush', 'bonus'), {}, rolls(...d6(4, 4)));
      expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: edition === '5.1' ? 11 : 19 });
      expect(beats[0]).toMatchObject({ is: 'use', targets: ['foe'] });
      expect(isHeld(battle)).toBe(true);
      dropHold(battle);
      battle.round++;
      a.spent = freshTurn();
      expect(waysOf(battle, 'bonus')).toEqual(['fist', 'push', 'grip', 'guard']);
    }
  );

  it.each(BOOKS)(
    'is held up in the air where it was flying, and comes to no harm till it is let go of (%s)',
    (edition) => {
      const battle = room(edition, { speed: { walk: 30, fly: 30 } });
      const foe = fighterIn(battle, 'foe');
      foe.up = 20;
      const beats = grip(battle);
      expect([isHeld(battle), foe.up, beats.some((beat) => beat.is === 'fall')]).toEqual([true, 20, false]);
      tell(battle, 'fist', { targets: ['foe2'] });
      expect(isHeld(battle)).toBe(false);
    }
  );

  it('is crushed the harder from a higher slot', () => {
    const battle = room('5.1');
    const a = fighterIn(battle, 'a');
    const high = usesOf(battle, a, 'action').find(({ cast: by }) => by?.way === 'grip' && by.level === 7)!;
    perform(battle, a, high, { targets: ['foe'] }, rolls(...d20(18, 18, 2)));
    const beats = perform(battle, a, useOf(battle, 'crush', 'bonus'), {}, rolls(...d6(6, 2)));
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 15 });
  });

  it('is let go of as the hand goes off, takes hold of another, or is no more', () => {
    const battle = room('5.2.1');
    grip(battle);
    tell(battle, 'fist', { targets: ['foe2'] });
    expect(isHeld(battle)).toBe(false);
    tell(battle, 'grip', { targets: ['foe'] }, d20(2));
    expect(isHeld(battle)).toBe(true);
    fighterIn(battle, 'foe2').at = cell(9, 8);
    tell(battle, 'grip', { targets: ['foe2'] }, d20(2));
    expect([isHeld(battle), isHeld(battle, 'foe2')]).toEqual([false, true]);
    theHand(battle).hand!.hp = 1;
    const foe2 = fighterIn(battle, 'foe2');
    battle.turn = 'foe2';
    const club = usesOf(battle, foe2, 'action').find(({ action }) => action.name === 'Club')!;
    perform(battle, foe2, club, { targets: ['hand:a'] }, rolls(...d20(19)));
    expect(isHeld(battle, 'foe2')).toBe(false);
  });

  it('is kept hold of as the hand turns on another it can get to from there', () => {
    const battle = room('5.2.1');
    grip(battle);
    theHand(battle).at = cell(7, 9);
    fighterIn(battle, 'foe2').at = cell(12, 7);
    tell(battle, 'fist', { targets: ['foe2'] }, d20(15));
    expect([isHeld(battle), offHand(battle, fighterIn(battle, 'foe2'))]).toEqual([true, 5]);
  });

  it('strikes the hand that holds it none the worse for that, by the newer rules', () => {
    const battle = room('5.2.1');
    grip(battle);
    battle.turn = 'foe';
    const foe = fighterIn(battle, 'foe');
    fighterIn(battle, 'b').at = cell(9, 11);
    const club = usesOf(battle, foe, 'action').find(({ action }) => action.name === 'Club')!;
    const modeAt = (target: string): string | undefined => {
      foe.spent = freshTurn();
      const [blow] = perform(battle, foe, club, { targets: [target] }, rolls()).filter((beat) => beat.is === 'attack');
      return blow.roll?.mode;
    };
    expect(modeAt('hand:a')).toBe('plain');
    expect(modeAt('b')).toBe('disadvantage');
  });

  it.each([
    ['medium', 30],
    ['small', 60],
  ] as const)('is dragged off half as far as the hand goes, or as far where it is small enough: %s', (size, feet) => {
    const battle = room('5.2.1', { size });
    grip(battle);
    const a = fighterIn(battle, 'a');
    battle.round++;
    a.spent = freshTurn();
    const { key, asks } = handUsesOf(battle, a).find(({ way }) => way === 'haul')!;
    expect(asks).toBe('place');
    const reach = cellsToPutAt(battle, a, key);
    const farOff = reach.map((to) => feetBetween(battle.ground.grid, { at: to, span: 1 }, fighterIn(battle, 'foe')));
    expect(Math.max(...farOff)).toBe(Math.min(feet, 50));
    expect(reach).not.toContain(at(battle, 'b'));
    expect(takenBy(battle, a, key, cell(9, 16))).toEqual({ cells: [cell(9, 16)], caught: [] });
    doByHand(battle, a, { key, at: cell(9, 16) }, rolls());
    expect(at(battle)).toBe(cell(9, 16));
    expect(offHand(battle, fighterIn(battle, 'foe'))).toBeLessThanOrEqual(5);
    expect(isHeld(battle)).toBe(true);
  });
});

describe('a hand gone before somebody', () => {
  it('is between the two, wherever they go, and half cover from that one alone (5.1)', () => {
    const battle = room('5.1');
    const [a, foe, foe2] = ['a', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
    foe2.at = cell(15, 16);
    const beats = cast(battle, 'guard', { targets: ['foe'] });
    expect(beats).toContainEqual({ is: 'guards', who: 'a', spell: HAND, whom: 'foe' });
    expect(theHand(battle).at! % COLS).toBeGreaterThan(3);
    expect(theHand(battle).at! % COLS).toBeLessThan(8);
    expect(coverFrom(battle, foe, a)).toBe(2);
    expect(coverFrom(battle, foe2, a)).toBe(0);
    expect(coverFrom(battle, foe, fighterIn(battle, 'b'))).toBe(0);
    foe.at = cell(3, 2);
    tellNothing(battle);
    expect(Math.floor(theHand(battle).at! / COLS)).toBeGreaterThan(2);
    expect(Math.floor(theHand(battle).at! / COLS)).toBeLessThan(9);
    tell(battle, 'fist', { targets: ['foe2'] });
    expect(coverFrom(battle, foe, a)).toBe(0);
  });

  it.each([
    [10, false],
    [26, false],
    [27, true],
  ])(
    'is in the way of whoever is no stronger than it, and slow going for others: strength %i (5.1)',
    (strength, may) => {
      const battle = room('5.1', { scores: [strength, 10, 10, 10, 10, 10] });
      const foe = fighterIn(battle, 'foe');
      cast(battle, 'guard', { targets: ['foe'] });
      const reach = reachFor(battle, foe, 1000);
      const beside = [...battle.ground.cells.keys()].filter(
        (to) => feetBetween(battle.ground.grid, { at: to, span: 1 }, fighterIn(battle, 'a')) === 5
      );
      expect(beside.some((to) => reach.stops(to))).toBe(may);
      const other = reachFor(battle, fighterIn(battle, 'foe2'), 1000);
      expect(beside.some((to) => other.stops(to))).toBe(true);
      if (may) expect(reach.feet[cell(4, 10)]).toBeGreaterThan(other.feet[cell(4, 10)] - 30);
    }
  );

  it('is in the way of nothing but coming nearer its caster than it is (5.1)', () => {
    const battle = room('5.1');
    const foe = fighterIn(battle, 'foe');
    cast(battle, 'guard', { targets: ['foe'] });
    foe.at = cell(15, 10);
    tellNothing(battle);
    const stops = (to: number): boolean => reachFor(battle, foe, 1000).stops(to);
    const hand = handSpaceOf(theHand(battle)).at % COLS;
    expect(hand).toBe(7);
    expect([stops(cell(hand + 2, 10)), stops(cell(hand - 1, 10))]).toEqual([true, false]);
    foe.at = cell(4, 10);
    tellNothing(battle);
    expect([stops(cell(4, 9)), stops(cell(5, 10))]).toEqual([true, true]);
  });

  it('is in the way where it is put, of whatever goes through it, and slow going for its caster’s foes (5.2.1)', () => {
    const battle = room('5.2.1');
    const [a, b, foe] = ['a', 'b', 'foe'].map((id) => fighterIn(battle, id));
    const { key, asks } = handUsesOf(battle, a).find(({ way }) => way === 'guard')!;
    expect(asks).toBe('place');
    expect(cellsToPutAt(battle, a, key)).toContain(cell(5, 10));
    expect(takenBy(battle, a, key, cell(5, 10))?.cells).toEqual([cell(5, 10), cell(6, 10), cell(5, 11), cell(6, 11)]);
    const beats = doByHand(battle, a, { key, at: cell(5, 10) }, rolls());
    expect(beats).toContainEqual({ is: 'guards', who: 'a', spell: HAND });
    battle.round++;
    a.spent = freshTurn();
    const again = handUsesOf(battle, a).find(({ way, as }) => way === 'guard' && as === 'bonus')!.key;
    const places = cellsToPutAt(battle, a, again);
    expect([places.includes(cell(17, 10)), places.includes(cell(18, 10))]).toEqual([true, false]);
    expect(coverFrom(battle, foe, a)).toBe(2);
    expect(coverFrom(battle, foe, b)).toBe(0);
    b.at = cell(1, 4);
    foe.at = cell(3, 1);
    expect(coverFrom(battle, foe, a)).toBe(0);
    foe.at = cell(7, 10);
    b.at = cell(7, 11);
    const feetTo = (who: Fighter, to: number): number => reachFor(battle, who, 60).feet[to];
    expect(feetTo(foe, cell(6, 10))).toBe(10);
    expect(feetTo(b, cell(6, 11))).toBe(5);
    foe.at = cell(5, 10);
    expect(coverFrom(battle, foe, a)).toBe(2);
    foe.at = cell(8, 10);
    expect(coverFrom(battle, foe, a)).toBe(2);
    foe.up = 60;
    expect(coverFrom(battle, foe, a)).toBe(0);
  });
});

describe('a creature with a hand of its own to see to', () => {
  /** Has the caster see to its turn itself, with nothing to do but by the hand. */
  const itself = (battle: Battle): Beat[] => {
    const a = fighterIn(battle, 'a');
    a.creature = { ...a.creature, speed: { walk: 0 } };
    battle.turn = 'a';
    a.spent = freshTurn();
    return takeStep(battle, a, rolls(...d20(15))) ?? [];
  };

  it.each(BOOKS)('makes it, and has it go on by itself (%s)', (edition) => {
    const battle = room(edition);
    expect(itself(battle)).toContainEqual(expect.objectContaining({ is: 'use', spell: HAND }));
    expect(battle.standing).toHaveLength(1);
    battle.round++;
    const a = fighterIn(battle, 'a');
    a.spent = { ...freshTurn(), action: true };
    battle.turn = 'a';
    const beats = takeStep(battle, a, rolls(...d20(15))) ?? [];
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', spell: HAND, as: 'bonus' }));
  });

  /**
   * What the hand is best had do one way, by one who counts every point of harm and a tenth of whatever slows a foe.
   */
  const best = (battle: Battle, use: Use): ReturnType<typeof bestOfHand> =>
    bestOfHand(battle, fighterIn(battle, 'a'), use, {
      foes: [fighterIn(battle, 'foe')],
      weightOf: () => 10,
      worthOfHarm: (_, harm) => harm,
      struck: () => 8,
      asked: () => ({ fails: 0.5, worth: 1 }),
      dealt: () => 10,
    });

  it('counts on crushing whom it takes hold of, but has hold of already but once', () => {
    const battle = room('5.2.1');
    expect(best(battle, useOf(battle, 'grip', 'action'))).toEqual({ worth: 8.5, aim: { targets: ['foe'] } });
    grip(battle);
    battle.round++;
    fighterIn(battle, 'a').spent = freshTurn();
    expect(best(battle, useOf(battle, 'grip', 'bonus')).worth).toBe(0);
    expect(best(battle, useOf(battle, 'crush', 'bonus')).worth).toBe(10);
  });

  it('pushes a foe up to fall, or into a pit, sooner than away', () => {
    const older = room('5.1');
    const lifted = best(older, useOf(older, 'push', 'action'));
    expect(lifted.aim).toEqual({ targets: ['foe'], at: cell(9, 10), up: 20 });
    expect(lifted.worth).toBeCloseTo((7 + 2) * 0.5);
    const newer = room('5.2.1');
    expect(best(newer, useOf(newer, 'push', 'action')).worth).toBeCloseTo(0.5 * 0.5);
    newer.snares = [{ id: 'p', kind: 'pit', cells: [cell(10, 11)], tier: 0, known: true, sprung: 1 }];
    newer.ground = groundAfter(newer.ground, newer.snares);
    const pushed = best(newer, useOf(newer, 'push', 'action'));
    expect([pushed.aim.at, pushed.worth > 1]).toEqual([cell(10, 11), true]);
  });

  it('keeps off nobody it keeps off already', () => {
    const battle = room('5.1');
    expect(best(battle, useOf(battle, 'guard', 'action')).worth).toBeGreaterThan(0);
    cast(battle, 'guard', { targets: ['foe'] });
    battle.round++;
    fighterIn(battle, 'a').spent = freshTurn();
    expect(best(battle, useOf(battle, 'guard', 'bonus')).worth).toBe(0);
  });

  it('crushes whom it holds', () => {
    const battle = room('5.2.1');
    grip(battle);
    battle.round++;
    const a = fighterIn(battle, 'a');
    a.spent = { ...freshTurn(), action: true };
    a.creature = { ...a.creature, speed: { walk: 0 } };
    const beats = takeStep(battle, a, rolls(...d6(4, 6))) ?? [];
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 27 });
  });

  it('breaks the hand that holds it, where there is nothing better to do', () => {
    const battle = room('5.2.1', { speed: { walk: 0 } });
    grip(battle);
    battle.turn = 'foe';
    theHand(battle).hand!.hp = 5;
    const beats = takeStep(battle, fighterIn(battle, 'foe'), rolls(...d20(19))) ?? [];
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', target: 'hand:a' }));
  });
});

/** Lets go of whoever the hand holds. */
function dropHold(battle: Battle): void {
  for (const one of battle.fighters) one.effects = one.effects.filter(({ from }) => from !== handIdOf('a'));
}

/** Has a friend do something that changes nothing, after which everything is as it lies. */
function tellNothing(battle: Battle): void {
  battle.turn = 'b';
  const b = fighterIn(battle, 'b');
  b.spent = freshTurn();
  const club = usesOf(battle, b, 'action').find(({ action }) => action.name === 'Club')!;
  perform(battle, b, club, { targets: ['foe2'] }, rolls(...d20(2)));
}
