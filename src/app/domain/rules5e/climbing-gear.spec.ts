import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, openGround } from '@axe/domain/rules5e/battle-ground';
import { climbDown, climbUp, mayClimb, mayRope } from '@axe/domain/rules5e/climbing';
import { withoutAnchor } from '@axe/domain/rules5e/climbing-gear';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { ROPED } from '@axe/domain/rules5e/gear-kit';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { shove } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare, stepOnSnares } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { reachFor } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 14;
const at = (col: number, row = 0): number => row * COLS + col;
const ANCHOR = 'action/gear/climbers-kit/anchor';
const plain = (): Creature => dummy({ hp: 200 });

/**
 * Somebody in the way of a pit so deep, open or yet to open, with some goods, a friend beside it, and a foe far off.
 */
function byPit(
  goods: Goods | undefined,
  { edition = '5.2.1', tier = 1, up }: { edition?: RulesEdition; tier?: number; up?: number } = {}
): { battle: Battle; me: Fighter; pal: Fighter; snare: Snare } {
  const snare: Snare = { id: 'p', kind: 'pit', cells: [at(2)], tier, sprung: 1, known: true };
  const ground: BattleGround = openGround(COLS, 3);
  const battle = battleOf(
    [
      ['me', plain(), up === undefined ? 1 : 2, 0],
      ['pal', plain(), 3, 0],
      ['foe', dummy({ hp: 200 }), 13, 2],
    ],
    { edition, ground: groundAfter(ground, [snare]) }
  );
  battle.snares = [snare];
  battle.round = 2;
  battle.turn = 'me';
  if (goods) battle.goods = { ...goods };
  const me = fighterIn(battle, 'me');
  if (up !== undefined) me.up = up;
  return { battle, me, pal: fighterIn(battle, 'pal'), snare };
}

const has = (battle: Battle, who: Fighter, key: string): boolean =>
  handUsesOf(battle, who).some((use) => use.key === key && use.isReady);

const feetTo = (battle: Battle, who: Fighter, cell: number): number => reachFor(battle, who, 500, 0).feet[cell];

/** Has somebody do something with its action by hand, as it has to be able to. */
function does(battle: Battle, who: Fighter, key: string, ...dice: (readonly [number, number])[]): void {
  who.spent = freshTurn();
  expect(doByHand(battle, who, { key }, rolls(...dice)), key).not.toBeNull();
}

describe('a kit for climbing', () => {
  it('gets whoever has it up the smooth walls of a pit by the newer rules, two feet of moving for each', () => {
    const { battle, me } = byPit({}, { tier: 0, up: -10 });
    expect(feetTo(battle, me, at(3))).toBe(Infinity);
    battle.goods = { 'climbers-kit': 1 };
    expect(feetTo(battle, me, at(3))).toBe(25);
  });

  it('is what one anchors itself with by an action, and is in use till that is undone', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me } = byPit({ 'climbers-kit': 1 }, { edition });
      does(battle, me, ANCHOR);
      expect(me.spent.action).toBe(true);
      expect([goodsLeft(battle, 'climbers-kit'), has(battle, me, ANCHOR)]).toEqual([0, false]);
      const undo = `${edition === '5.1' ? 'action' : 'bonus'}/gear/climbers-kit/unhook`;
      does(battle, me, undo);
      expect(me.effects).toEqual([]);
      expect(goodsLeft(battle, 'climbers-kit')).toBe(1);
    }
    const two = byPit({ 'climbers-kit': 2 });
    does(two.battle, two.me, ANCHOR);
    two.me.spent = freshTurn();
    expect(has(two.battle, two.me, ANCHOR)).toBe(false);
  });

  it('keeps one from going farther than 25 feet from there', () => {
    const { battle, me } = byPit({ 'climbers-kit': 1 }, { edition: '5.1' });
    me.at = at(5, 1);
    does(battle, me, ANCHOR);
    expect(feetTo(battle, me, at(10, 1))).toBe(25);
    expect(feetTo(battle, me, at(11, 1))).toBe(Infinity);
  });

  it('has one fall no farther than 25 feet, harmed as by such a fall, to hang there and not lie down', () => {
    const { battle, me, snare } = byPit({ 'climbers-kit': 1 }, { tier: 2 });
    does(battle, me, ANCHOR);
    snare.sprung = 0;
    battle.ground = openGround(COLS, 3);
    me.at = at(2);
    const beats = stepOnSnares(battle, me, at(1), rolls([3, 6], [4, 6])).beats;
    expect(beats.filter(({ is }) => is === 'fall')).toMatchObject([{ feet: 25 }]);
    expect([me.up, me.hp, me.effects.some(({ condition }) => condition === 'prone')]).toEqual([-25, 193, false]);
    me.effects.push({ name: 'x', from: 'foe', condition: 'unconscious' });
    settleStanding(battle, rolls());
    expect(me.up).toBe(-25);
  });

  it('has one that lets go of the wall below that fall only so far as well', () => {
    const { battle, me } = byPit({ 'climbers-kit': 1 }, { tier: 2, up: -20 });
    me.climbing = true;
    does(battle, me, ANCHOR);
    expect(climbDown(battle, me, 500)).toMatchObject([{ is: 'climb', feet: 25, down: true }]);
    me.up = -30;
    me.climbing = undefined;
    settleStanding(battle, rolls([1, 6]));
    expect(me.up).toBe(-45);
  });

  it('lets one no farther than 25 feet up the wall, nor out over the brink from deeper', () => {
    const { battle, me } = byPit({ 'climbers-kit': 1 }, { tier: 2, up: -40 });
    me.climbing = true;
    does(battle, me, ANCHOR);
    expect(feetTo(battle, me, at(3))).toBe(Infinity);
    expect(climbUp(battle, me, 500)).toMatchObject([{ is: 'climb', feet: 25, left: 15 }]);
    expect(climbUp(battle, me, 500)).toEqual([]);
    expect(mayClimb(battle, me, 500)).toBe(false);
    me.up = -20;
    expect(mayClimb(battle, me, 500)).toBe(true);
  });

  it('is let go of by whoever is taken farther than that, and left behind with the floor', () => {
    const { battle, me } = byPit({ 'climbers-kit': 1 });
    me.at = at(5, 1);
    does(battle, me, ANCHOR);
    expect(withoutAnchor(me.effects)).toEqual([]);
    shove(battle, { ...me, at: at(4, 1) } as Fighter, me, 25, { name: 'x' }, rolls());
    settleStanding(battle, rolls());
    expect([me.at, me.effects.length]).toEqual([at(10, 1), 1]);
    me.at = at(11, 1);
    settleStanding(battle, rolls());
    expect(me.effects).toEqual([]);
  });

  it('anchors nobody on the wing', () => {
    const { battle, me } = byPit({ 'climbers-kit': 1 });
    expect(has(battle, me, ANCHOR)).toBe(true);
    me.up = 10;
    expect(has(battle, me, ANCHOR)).toBe(false);
  });
});

describe('a rope of the party’s', () => {
  it('is let down to a friend in a pit by anybody with one left, and hangs there after that', () => {
    const { battle, me, pal, snare } = byPit({ rope: 1 }, { up: -30 });
    battle.turn = 'pal';
    expect(mayRope(battle, pal, me)).toBe(true);
    battle.goods = {};
    expect(mayRope(battle, pal, me)).toBe(false);
    battle.goods = { 'silk-rope': 1 };
    expect(mayRope(battle, pal, me)).toBe(true);
    snare.roped = true;
    expect([goodsLeft(battle, 'silk-rope'), goodsLeft(battle, 'rope')]).toEqual([0, 0]);
    battle.goods = { 'silk-rope': 1, rope: 1 };
    expect([goodsLeft(battle, 'silk-rope'), goodsLeft(battle, 'rope')]).toEqual([1, 0]);
  });

  it('is one’s own where nobody counts what the party has', () => {
    const { battle, me } = byPit(undefined, { up: -30 });
    const pal = fighterIn(battle, 'pal');
    expect(mayRope(battle, pal, me)).toBe(false);
    pal.creature = { ...pal.creature, tags: [ROPED] };
    expect(mayRope(battle, pal, me)).toBe(true);
    battle.goods = {};
    expect(mayRope(battle, pal, me)).toBe(false);
  });

  it('may be a ladder into a pit no deeper than that is long', () => {
    const shallow = byPit({ ladder: 1 }, { tier: 0, up: -10 });
    const deep = byPit({ ladder: 1 }, { up: -30 });
    expect([shallow, deep].map(({ battle, me, pal }) => mayRope(battle, pal, me))).toEqual([true, false]);
  });
});

describe('a hook for a rope', () => {
  const HOOK = 'action/gear/grappling-hook/hook';

  it('is thrown up out of a pit by the newer rules, and catches with a check of Acrobatics', () => {
    const { battle, me, snare } = byPit({ 'grappling-hook': 1, rope: 1 }, { up: -30 });
    does(battle, me, HOOK, [12, 20]);
    expect(snare.roped).toBeUndefined();
    does(battle, me, HOOK, [13, 20]);
    expect(snare.roped).toBe(true);
    expect([has(battle, me, HOOK), goodsLeft(battle, 'rope')]).toEqual([false, 0]);
    expect(feetTo(battle, me, at(3))).toBe(65);
  });

  it('takes a rope as well, a pit no deeper than fifty feet, and nobody who stands out of one', () => {
    const cases = [
      byPit({ 'grappling-hook': 1 }, { up: -30 }),
      byPit({ rope: 1 }, { up: -30 }),
      byPit({ 'grappling-hook': 1, rope: 1 }, { tier: 2, up: -60 }),
      byPit({ 'grappling-hook': 1, rope: 1 }),
      byPit({ 'grappling-hook': 1, rope: 1 }, { edition: '5.1', up: -30 }),
      byPit({ 'grappling-hook': 1, rope: 1 }, { tier: 2, up: -50 }),
    ];
    expect(cases.map(({ battle, me }) => has(battle, me, HOOK))).toEqual([false, false, false, false, false, true]);
  });
});
