import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { heldThingsOf } from '@axe/domain/rules5e/grips';
import type { HandUse } from '@axe/domain/rules5e/hand';
import { prospectsOf } from '@axe/domain/rules5e/hand';
import { handReach } from '@axe/domain/rules5e/hand';
import { itemSpellOf } from '@axe/domain/rules5e/item-spells';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { castsAt, thingsOfPlace } from '@axe/domain/rules5e/struck-things';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dealtTo, dummy, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const LEAF = 5 * COLS + 10;
const DOOR = `fix:door:${LEAF}`;

/** Somebody with one magic thing in hand or on, a foe beside them, and a locked door six cells off past which one waits. */
function holding(
  id: string,
  edition: RulesEdition = '5.2.1',
  me: Creature = heroOf('cleric', 5, edition)
): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', withGear(me, [id], edition), 4, 5],
      ['foe', dummy({ hp: 300, ac: 10 }), 5, 5],
      ['foe2', dummy(), 13, 5],
    ],
    { edition }
  );
  for (let row = 0; row < COLS; row++) battle.ground.cells[row * COLS + 10] |= GROUND.solid | GROUND.opaque;
  battle.locks = [{ cells: [LEAF] }];
  const [one, foe] = battle.fighters;
  one.grip = heldThingsOf(one);
  return { battle, me: one, foe };
}

const withCharges =
  (count: number) =>
  ({ charges }: HandUse): boolean =>
    charges?.count === count;
const hitting = (count: number) => rolls([15, 20], ...Array.from({ length: count }, () => [10, 10] as const));
const chargesOf = (battle: Battle, me: Fighter, name: string) =>
  offered(battle, me, name).flatMap(({ charges, left, isReady }) =>
    charges && isReady ? [[charges.count, charges.level, left]] : []
  );

describe('charges put into what a magic item casts', () => {
  it.each(RULES_EDITIONS)('are one to three into a wand, each past the first a level more, by %s', (edition) => {
    const { battle, me } = holding('wand-of-fireballs', edition, heroOf('wizard', 5, edition));
    const own = offered(battle, me, 'fireball').filter(({ castWith }) => castWith === 'wand-of-fireballs');
    const levels = edition === '5.1' ? [3, 4, 5, 6, 7, 8, 9] : [3, 4, 5];
    expect(own.map(({ charges }) => charges)).toEqual(levels.map((level, nth) => ({ count: nth + 1, level })));
    handDoes(battle, me, 'fireball', { at: 5 * COLS + 7 }, rolls(), (use) => !!use.castWith && withCharges(3)(use));
    expect(me.used['wand-of-fireballs']).toBe(3);
  });

  it.each(RULES_EDITIONS)(
    'are as many as are left at the most, and one to four of a staff of healing, by %s',
    (edition) => {
      const { battle, me } = holding('staff-of-healing', edition);
      const own = (): unknown[] => chargesOf(battle, me, 'cure-wounds');
      expect(own()).toEqual([1, 2, 3, 4].map((count) => [count, count, 10]));
      me.used['staff-of-healing'] = 8;
      expect(own()).toEqual([1, 2].map((count) => [count, count, 2]));
    }
  );
});

describe('a ring of the ram', () => {
  it.each(RULES_EDITIONS)('deals 2d10 and pushes five feet for each charge, by %s', (edition) => {
    for (const count of [1, 2, 3]) {
      const { battle, me, foe } = holding('ring-of-the-ram', edition);
      const beats = handDoes(battle, me, 'ring-of-the-ram', { targets: ['foe'] }, hitting(8), withCharges(count));
      expect(beats.find((beat): beat is Extract<Beat, { is: 'attack' }> => beat.is === 'attack')?.roll.bonus).toBe(7);
      expect([dealtTo(beats, 'foe'), foe.at - 5 * COLS, me.used['ring-of-the-ram']]).toEqual([
        { force: 20 * count },
        5 + count,
        count,
      ]);
    }
  });

  it('breaks something far off by a check of its own, five better for each charge, and is no attack then', () => {
    const at = (count: number, face: number): { beats: Beat[]; battle: Battle } => {
      const { battle, me } = holding('ring-of-the-ram');
      me.effects.push({ name: 'x', from: 'foe', condition: 'poisoned' });
      const beats = handDoes(battle, me, 'ring-of-the-ram', { targets: [DOOR] }, rolls([face, 20]), withCharges(count));
      return { beats, battle };
    };
    const { beats, battle } = at(2, 5);
    const roll = { faces: [5], mode: 'plain', bonus: 10, total: 15 };
    expect(beats).toContainEqual({ is: 'burst', who: 'me', thing: DOOR, dc: 15, roll, made: true });
    expect([beats.some(({ is }) => is === 'attack'), battle.locks]).toEqual([false, []]);
    expect(at(2, 4).battle.locks).toHaveLength(1);
    expect(at(3, 1).beats).toContainEqual(
      expect.objectContaining({ is: 'burst', made: true, roll: expect.objectContaining({ total: 16 }) })
    );
  });

  it('is turned on what strength breaks, but on nothing magic by the newer rules', () => {
    const [door] = thingsOfPlace(holding('ring-of-the-ram').battle).filter(({ id }) => id === DOOR);
    for (const [edition, magic] of [
      ['5.1', true],
      ['5.2.1', false],
    ] as const) {
      const spell = itemSpellOf('ring-of-the-ram', edition)!;
      const turned = [door, { ...door, isPlain: false }, { ...door, bursts: undefined }];
      expect(turned.map((one) => castsAt(spell, one))).toEqual([true, magic, false]);
    }
  });

  it('tells how likely that is, for each number of charges, and leaves what it breaks with no fight on', () => {
    const { battle, me } = holding('ring-of-the-ram');
    const [one, , three] = offered(battle, me, 'ring-of-the-ram');
    const chances = [one, three].map(({ key }) => {
      const found = prospectsOf(battle, me, key, handReach(battle, me)).find(({ who }) => who === DOOR);
      return found && [found.is, Math.round(found.chance * 100)];
    });
    expect(chances).toEqual([
      ['fails', 55],
      ['fails', 100],
    ]);
  });

  it('is turned with no fight on on what it breaks, and on nobody', () => {
    const { battle, me } = holding('ring-of-the-ram');
    const [use] = asideUsesOf(battle, me).filter(({ name }) => name === 'ring-of-the-ram');
    expect(doAside(battle, me, { key: use.key, targets: ['foe'] }, rolls())).toBeNull();
    const beats = doAside(battle, me, { key: use.key, targets: [DOOR] }, rolls([10, 20]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'burst', thing: DOOR, made: true }));
    expect([battle.locks, me.used['ring-of-the-ram']]).toEqual([[], 1]);
  });
});

describe('a staff of striking', () => {
  const STAFF = 'staff-of-striking/Quarterstaff';

  /** Somebody who has just hit with it, with so many of its charges spent before. */
  function hit(used = 0): { battle: Battle; me: Fighter } {
    const { battle, me } = holding(STAFF, '5.2.1', heroOf('wizard', 1));
    me.used[STAFF] = used;
    handDoes(battle, me, blowOfItem(STAFF), { targets: ['foe'] }, rolls([15, 20], [6, 8]));
    return { battle, me };
  }

  it('offers one to three of its charges once it has hit, no more than are left, and a die of force for each', () => {
    const { battle, me } = hit();
    const uses = offered(battle, me, 'staff-of-striking');
    expect(uses.map(({ charges, struck, isFree }) => [charges?.count, struck, isFree])).toEqual([
      [1, 'foe', true],
      [2, 'foe', true],
      [3, 'foe', true],
    ]);
    const beats = handDoes(battle, me, 'staff-of-striking', {}, rolls([6, 6], [5, 6]), withCharges(2));
    expect([dealtTo(beats, 'foe'), me.used[STAFF]]).toEqual([{ force: 11 }, 2]);
    expect(offered(battle, me, 'staff-of-striking')).toEqual([]);

    const spent = hit(9);
    expect(offered(spent.battle, spent.me, 'staff-of-striking').map(({ charges }) => charges?.count)).toEqual([1]);
  });

  it('offers none of it before it hits', () => {
    const { battle, me } = holding(STAFF, '5.2.1', heroOf('wizard', 1));
    expect(offered(battle, me, 'staff-of-striking')).toEqual([]);
    handDoes(battle, me, 'Unarmed Strike', { targets: ['foe'] }, rolls([15, 20], [6, 8]));
    expect(offered(battle, me, 'staff-of-striking')).toEqual([]);
  });
});
