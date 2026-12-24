import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, mayDoAside } from '@axe/domain/rules5e/casting-aside';
import { canSee } from '@axe/domain/rules5e/conditions';
import { shelterOf } from '@axe/domain/rules5e/domes';
import { mayStrikeAt } from '@axe/domain/rules5e/fit-for';
import { doByHand, type HandReach, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, CreatureSize, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 24;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const LONG_REST_S = 8 * 60 * 60;

/** Nine places within 10 feet of the one in the middle, but for that beside them on the right. */
const CLOSE = [
  ...[-1, 0, 1].map((col) => [col, -1] as const),
  ...[-1, 0, 1].map((col) => [col, 1] as const),
  ...([
    [-1, 0],
    [0, -2],
    [0, 2],
  ] as const),
];

interface Camp {
  readonly battle: Battle;
  readonly me: Fighter;
  readonly pal: Fighter;
  readonly foe: Fighter;
}

/** One who may put up a dome in the middle of a hall, a friend beside them, and a foe who casts out of it. */
function camp({
  edition = '5.2.1',
  size = 'medium',
  at = [11, 10],
  hex = false,
  many = 0,
}: {
  edition?: RulesEdition;
  size?: CreatureSize;
  at?: readonly [number, number];
  hex?: boolean;
  many?: number;
} = {}): Camp {
  const ground = openGround(COLS, 20);
  if (hex) ground.grid.type = 1;
  const battle = battleOf(
    [
      ['me', casterOf({ 'tiny-hut': 3, 'fire-bolt': 0 }, { hp: 60 }), 10, 10],
      ['pal', dummy({ hp: 60, size }), at[0], at[1]],
      ['foe', casterOf({ 'fire-bolt': 0, 'magic-missile': 1, fireball: 4 }, { hp: 60 }), 18, 10],
      ...CLOSE.slice(0, many).map(([col, row], n) => [`p${n}`, dummy(), 10 + col, 10 + row] as const),
    ],
    { edition, ground }
  );
  const [me, pal, foe] = ['me', 'pal', 'foe'].map((id) => fighterIn(battle, id));
  return { battle, me, pal, foe };
}

const hutOf = ({ battle, me }: Camp) =>
  asideUsesOf(battle, me).find(({ name, ritual }) => name === 'tiny-hut' && !ritual);

function pitch(one: Camp): Camp {
  doAside(one.battle, one.me, { key: hutOf(one)!.key }, rolls());
  return one;
}

const STILL: HandReach = {
  cells: [],
  feetTo: () => Infinity,
  wayTo: () => [],
  isDaring: () => false,
  upAt: () => undefined,
};

/**
 * Whether one of the spells of somebody, or their blow, does anything to another, from where they stand or walking up
 * to them.
 */
function mayStrike({ battle }: Camp, by: Fighter, target: Fighter, name: string, reach?: HandReach): boolean {
  battle.turn = by.id;
  const use = handUsesOf(battle, by).find((one) => one.name === name)!;
  return prospectsOf(battle, by, use.key, reach ?? handReach(battle, by)).some(
    ({ who, chance }) => who === target.id && chance > 0
  );
}

describe('a dome', () => {
  it.each(BOOKS)('lets those in it as it is put up go in and out, and nobody else, %s', (edition) => {
    const { battle, me, foe } = pitch(camp({ edition }));
    const goesTo = (who: Fighter, at: number): boolean => Number.isFinite(handReach(battle, who).feetTo(at));
    expect([goesTo(me, cell(14, 10)), goesTo(foe, cell(13, 10)), goesTo(foe, cell(12, 10))]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('hides those in it from outside, and nobody outside from those in it', () => {
    const { battle, me, pal, foe } = pitch(camp());
    expect([canSee(battle, me, foe), canSee(battle, me, pal), canSee(battle, foe, me)]).toEqual([true, true, false]);
  });

  it('lets no blow or shot of anybody else through either way', () => {
    const one = pitch(camp({ at: [12, 10] }));
    one.foe.at = cell(13, 10);
    expect(mayStrike(one, one.foe, one.pal, 'Club')).toBe(false);
    expect(mayStrike(one, one.pal, one.foe, 'Club')).toBe(true);
    const shot: AttackAction = { kind: 'attack', name: 'Bow', text: '', to: 'ranged', bonus: 5, range: [80, 320] };
    const [strikes, isStruck] = [
      [one.foe, one.pal],
      [one.pal, one.foe],
    ].map(([by, target]) => mayStrikeAt(one.battle, by, target, shot));
    expect([strikes, isStruck]).toEqual([false, true]);
    one.foe.at = cell(9, 11);
    one.pal.at = cell(16, 10);
    expect(mayStrikeAt(one.battle, one.foe, one.pal, shot)).toBe(false);
  });

  it('has spells of a third level or lower cast through it neither way by the newer book, and none at all by the older', () => {
    const through = BOOKS.map((edition) => {
      const one = pitch(camp({ edition }));
      const { battle, me, pal, foe } = one;
      battle.turn = foe.id;
      const ball = handUsesOf(battle, foe).find(({ name }) => name === 'fireball')!;
      const before = [me.hp, pal.hp];
      doByHand(battle, foe, { key: ball.key, at: cell(12, 10) }, rolls());
      const isBurnt = me.hp < before[0] || pal.hp < before[1];
      return [mayStrike(one, me, foe, 'fire-bolt', STILL), isBurnt];
    });
    expect(through).toEqual([
      [false, false],
      [false, true],
    ]);
  });

  it('cannot be put up over one too large or too many by the older book, nor one half out of it by the newer', () => {
    const may = (one: Camp): boolean => {
      const hut = hutOf(one);
      return hut !== undefined && mayDoAside(one.battle, one.me, { key: hut.key });
    };
    expect(BOOKS.map((edition) => may(camp({ edition, size: 'large' })))).toEqual([false, true]);
    expect(BOOKS.map((edition) => may(camp({ edition, size: 'large', at: [12, 10] })))).toEqual([false, false]);
    expect(BOOKS.map((edition) => may(camp({ edition, many: 8 })))).toEqual([true, true]);
    expect(BOOKS.map((edition) => may(camp({ edition, many: 9 })))).toEqual([false, true]);
  });

  it('is over as its caster leaves it, and as another is put up', () => {
    const { battle, me, pal } = pitch(camp());
    const [hut] = battle.standing;
    pal.at = cell(20, 3);
    settleStanding(battle, rolls());
    expect(battle.standing).toEqual([hut]);
    me.at = cell(20, 4);
    const beats = settleStanding(battle, rolls());
    expect([battle.standing, beats.some(({ is }) => is === 'fade')]).toEqual([[], true]);

    const again = pitch(pitch(camp()));
    expect(again.battle.standing).toHaveLength(1);
  });

  it('shelters a party all of which is in it through a long rest, on hexes alike', () => {
    for (const hex of [false, true]) {
      const { battle, me, pal } = pitch(camp({ hex }));
      expect(shelterOf(battle, [me, pal])).toEqual({ as: 'dome', spell: 'tiny-hut', seconds: LONG_REST_S });
      pal.at = cell(20, 3);
      expect(shelterOf(battle, [me, pal])).toBeUndefined();
    }
  });
});

it('opens a dwelling the party is safe in wherever they stand, for a day', () => {
  const battle = battleOf([
    ['me', casterOf({ 'magnificent-mansion': 7 }), 3, 3],
    ['pal', dummy(), 15, 15],
  ]);
  const [me, pal] = ['me', 'pal'].map((id) => fighterIn(battle, id));
  const use = asideUsesOf(battle, me).find(({ name }) => name === 'magnificent-mansion')!;
  const beats = doAside(battle, me, { key: use.key }, rolls());
  expect(beats).toContainEqual({ is: 'works', who: 'me', name: 'magnificent-mansion', wrought: { is: 'dwelling' } });
  expect(shelterOf(battle, [me, pal])).toEqual({
    as: 'dwelling',
    spell: 'magnificent-mansion',
    seconds: 24 * 60 * 60,
  });
});
