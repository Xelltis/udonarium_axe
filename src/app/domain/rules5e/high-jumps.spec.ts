import { blowRangeTo, strike } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { highJumpOf } from '@axe/domain/rules5e/gait';
import { highestLeap, leapToStrike } from '@axe/domain/rules5e/high-jumps';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const CLUB = dummy().actions![0] as AttackAction;

/** One of a strength, a leg to stand on and a club, with whatever else is told of it. */
const strong = (str: number, over: Partial<Creature> = {}): Creature =>
  dummy({ hp: 200, scores: [str, 10, 10, 10, 10, 10], ...over });

/** One of a strength beside a foe held up so many feet, on its own turn, having gone so many feet on foot. */
function under(me: Creature, up: number, onFoot = 10) {
  const battle = battleOf([
    ['me', me, 5, 5],
    ['foe', dummy({ hp: 200, speed: { walk: 30, fly: 30 } }), 6, 5],
  ]);
  const [one, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
  foe.up = up;
  one.spent = { feet: onFoot, dashed: 0, walks: 1, onFoot };
  return { battle, me: one, foe };
}

/** What a blow of one with a club came to: how high it leapt for that, and whether it struck at all. */
function struck({ battle, me, foe }: ReturnType<typeof under>) {
  const beats = strike(battle, me, CLUB, foe, rolls([19, 20]));
  return [beats.flatMap((beat) => (beat.is === 'leapsUp' ? [beat.feet] : [])), beats.some(({ is }) => is === 'attack')];
}

describe('how high one jumps', () => {
  it.each([
    [14, 5, 2.5],
    [10, 3, 1.5],
    [20, 8, 4],
    [2, 0, 0],
  ])('is three feet and the modifier of a strength of %d with a run up, and half of it without', (str, run, stand) => {
    const { me } = under(strong(str), 10);
    expect(highJumpOf(me)).toEqual({ running: run, standing: stand });
  });

  it.each([
    ['5.1', 'bulette', 15],
    ['5.1', 'frog', 5],
    ['5.1', 'giant-frog', 10],
    ['5.1', 'giant-toad', 10],
    ['5.2.1', 'frog', 5],
    ['5.2.1', 'giant-frog', 10],
    ['5.2.1', 'giant-toad', 10],
  ] as const)('is as far up as its book says with or without a run up for the %s %s', (edition, id, high) => {
    const { me } = under(rulesShelf(edition).monster(id), 10);
    expect(highJumpOf(me)).toEqual({ running: high, standing: high });
  });

  it('is three times as high for one a spell has jump so', () => {
    const { me } = under(strong(14), 10);
    me.effects.push({ name: 'jump', from: 'me', boon: { leapTimes: 3 } });
    expect(highJumpOf(me)).toEqual({ running: 15, standing: 7.5 });
  });
});

describe('a leap for a blow to reach somebody held up', () => {
  it('has one strike at the top of it, for as many feet of its moving, and come down on its feet', () => {
    const at = under(strong(14), 10);
    expect(blowRangeTo(at.battle, at.me, CLUB, at.foe)).toBeDefined();
    expect(struck(at)).toEqual([[5], true]);
    expect([at.me.up, at.me.spent.feet, at.foe.hp < 200]).toEqual([undefined, 15, true]);
  });

  it('is made by nobody whose blow reaches as it stands, nor is one too low to reach made at all', () => {
    expect(struck(under(strong(14), 5))).toEqual([[], true]);
    const high = under(strong(14), 15);
    expect([
      blowRangeTo(high.battle, high.me, CLUB, high.foe),
      leapToStrike(high.battle, high.me, CLUB, high.foe),
    ]).toEqual([null, 0]);
  });

  it.each([
    ['without a run up of ten feet', (at: ReturnType<typeof under>) => (at.me.spent.onFoot = 5)],
    [
      'lying down',
      (at: ReturnType<typeof under>) => at.me.effects.push({ name: 'x', from: 'foe', condition: 'prone' }),
    ],
    ['in the turn of another', (at: ReturnType<typeof under>) => (at.battle.turn = 'foe')],
    ['with no moving left for it', (at: ReturnType<typeof under>) => (at.me.spent.feet = 30)],
  ])('is out of reach of one %s', (_, make) => {
    const at = under(strong(14), 10);
    make(at);
    expect([highestLeap(at.battle, at.me), blowRangeTo(at.battle, at.me, CLUB, at.foe)]).toEqual([0, null]);
  });

  it('takes a run up of its own each time', () => {
    const at = under(strong(14), 10);
    struck(at);
    expect(blowRangeTo(at.battle, at.me, CLUB, at.foe)).toBeNull();
  });

  it('goes no higher than the ceiling lets one', () => {
    const at = under(strong(30), 15);
    expect(leapToStrike(at.battle, at.me, CLUB, at.foe)).toBe(10);
    at.battle.ground = {
      ...at.battle.ground,
      ceiling: { high: 10, cells: { get: (cell: number) => cell === at.me.at } },
    };
    expect(leapToStrike(at.battle, at.me, CLUB, at.foe)).toBe(0);
  });

  it('is made by one left to itself that gets a run up on its way there', () => {
    const { battle, me, foe } = under(strong(14), 10, 0);
    me.at -= 4;
    for (let step = 0; step < 2; step++) takeStep(battle, me, rolls([19, 20]));
    expect([foe.hp < 200, me.up, me.spent.feet]).toEqual([true, undefined, 25]);
  });
});
