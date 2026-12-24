import {
  ammoOf,
  gatherUp,
  isOutOfShot,
  leaveStrewn,
  ownAmmoIn,
  ownAmmoLeft,
  shotsOf,
  shotWith,
  slayingDrawn,
  strew,
  strewnBy,
} from '@axe/domain/rules5e/ammo';
import type { Pack } from '@axe/domain/rules5e/arming';
import type { Beat } from '@axe/domain/rules5e/battle';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { askedBy, handDoes } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { armedHero, type ArmedHow, blowOf, dueling } from '@axe/testing/rules5e-weapons';

const BOW: Pack['weapons'] = [{ of: 'longbow', count: 1 }];
const HIT = [15, 20] as const;
const MISS = [1, 20] as const;

const bowing = (edition: RulesEdition, how: ArmedHow = {}, foe: Partial<Creature> = {}) =>
  dueling(armedHero('fighter', edition, BOW, how), edition, 4, foe);

const hurts = (beats: readonly Beat[]) =>
  beats.flatMap((one) => (one.is === 'hurt' ? one.parts.map(({ type, amount }) => [type, amount]) : []));

describe('what a piece of ammunition is', () => {
  it('is told by what it is counted by', () => {
    expect(ammoOf('arrow')).toEqual({ kind: 'arrow', plus: 0, silvered: false });
    expect(ammoOf('silvered/bolt')).toEqual({ kind: 'bolt', plus: 0, silvered: true });
    expect(ammoOf('ammunition-2/arrow')).toMatchObject({ kind: 'arrow', plus: 2 });
    expect(ammoOf('ammunition-of-slaying/arrow+dragon')).toMatchObject({ kind: 'arrow', slays: 'dragon' });
    expect(ammoOf('coated/silvered/arrow')).toMatchObject({ kind: 'arrow', plus: 3, silvered: true, coated: true });
    expect([ammoOf('potion-of-healing'), ammoOf('axe')]).toEqual([null, null]);
  });
});

describe('shooting', () => {
  it('uses up a piece with each shot, hit or miss', () => {
    const { battle, me } = bowing('5.1');
    expect(ownAmmoLeft(me, 'arrow')).toBe(20);
    handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(HIT));
    expect(ownAmmoLeft(me, 'arrow')).toBe(19);
    me.spent.action = undefined;
    handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(MISS, MISS));
    expect([ownAmmoLeft(me, 'arrow'), me.strewn]).toEqual([18, { arrow: 2 }]);
  });

  it('cannot be done with nothing left to shoot', () => {
    const { battle, me } = bowing('5.1', { pack: { ammo: { arrow: 1 } } });
    const isReady = () =>
      handUsesOf(battle, me).some(({ sort, name, isReady: is }) => sort === 'blow' && name === 'Longbow' && is);
    expect(isReady()).toBe(true);
    me.quiver = { arrow: 0 };
    expect([isReady(), isOutOfShot(battle, me, blowOf(me.creature, 'Longbow'))]).toEqual([false, true]);
  });

  it('asks which piece to shoot where there is more than one sort', () => {
    const { battle, me } = bowing('5.1', { pack: { silvered: { arrow: 3 } } });
    const asked = askedBy(battle, () => handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(HIT)));
    expect(asked.about).toMatchObject({ is: 'shoots', who: 'me', name: 'Longbow', at: 'foe' });
    expect(asked.options.map(({ id, left }) => [id, left])).toEqual([
      ['arrow', 20],
      ['silvered/arrow', 3],
    ]);
  });

  it('left to itself spends silver on whoever takes less of plain ammunition', () => {
    const used = (foe: Partial<Creature>) => {
      const { battle, me } = bowing('5.1', { pack: { silvered: { arrow: 3 } } }, foe);
      handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(HIT));
      return ownAmmoIn(me).map(({ count }) => count);
    };
    expect(used({})).toEqual([19, 3]);
    expect(used({ withstands: ['piercing'] })).toEqual([20, 2]);
  });

  it('is surer and harder with enchanted ammunition out of the pouch, plain once it has hit', () => {
    const { battle, me, foe } = bowing('5.1');
    battle.pouch = { 'ammunition-2/arrow': 1 };
    const bow = blowOf(me.creature, 'Longbow');
    expect(shotsOf(battle, me, 'arrow').map(({ id }) => id)).toEqual(['arrow', 'ammunition-2/arrow']);
    expect(shotWith(battle, bow, 'ammunition-2/arrow', foe)).toMatchObject({ bonus: bow.bonus + 2, magical: true });
    handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(HIT));
    expect([battle.pouch, me.strewn]).toEqual([{}, { arrow: 1 }]);
  });

  it('left to itself keeps enchanted ammunition from a foe that will not last three plain shots', () => {
    const used = (hp: number) => {
      const { battle, me, foe } = bowing('5.1', {}, { hp: 500 });
      battle.pouch = { 'ammunition-2/arrow': 1 };
      foe.hp = hp;
      handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(HIT));
      return ownAmmoLeft(me, 'arrow') < 20 ? 'plain' : 'enchanted';
    };
    expect([used(8), used(100)]).toEqual(['plain', 'enchanted']);
  });

  it('keeps the enchantment of one that missed, for it to be found again', () => {
    const { battle, me } = bowing('5.1', {}, { ac: 25 });
    battle.pouch = { 'ammunition-2/arrow': 1 };
    handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(MISS));
    expect(me.strewn).toEqual({ 'ammunition-2/arrow': 1 });
  });
});

describe('ammunition shot at what eats it away', () => {
  /** What is there to be found again once a piece of ammunition has struck a creature of a book, or missed it. */
  function leftOf(
    edition: RulesEdition,
    monster: string,
    shot: string,
    die: typeof HIT | typeof MISS,
    over: Partial<Creature> = {}
  ): unknown {
    const { battle, me, foe } = bowing(edition);
    foe.creature = { ...rulesShelf(edition).monster(monster), ...over };
    foe.hp = foe.maxHp = 500;
    if (shot !== 'arrow') battle.pouch = { [shot]: 1 };
    handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(die, die));
    return me.strewn;
  }

  it.each([
    ['5.1', 'black-pudding'],
    ['5.1', 'gray-ooze'],
    ['5.1', 'rust-monster'],
    ['5.2.1', 'black-pudding'],
    ['5.2.1', 'gray-ooze'],
  ] as const)('is not to be found again where it hit, unless there is magic in it (%s %s)', (edition, monster) => {
    expect(leftOf(edition, monster, 'arrow', HIT)).toBeUndefined();
    expect(leftOf(edition, monster, 'arrow', MISS)).toEqual({ arrow: 1 });
    expect(leftOf(edition, monster, 'ammunition-2/arrow', HIT)).toEqual({ arrow: 1 });
    expect(leftOf(edition, monster, 'coated/arrow', HIT)).toEqual({ 'coated/arrow': 1 });
  });

  it.each([
    ['5.1', undefined],
    ['5.2.1', { arrow: 1 }],
  ] as const)('is by the newer rules eaten only where it dealt damage (%s)', (edition, left) => {
    expect(leftOf(edition, 'black-pudding', 'arrow', HIT, { immune: ['piercing'] })).toEqual(left);
  });
});

describe('ammunition of slaying', () => {
  const slaying = 'ammunition-of-slaying/arrow+dragon';

  it('has one of the kind it slays save against more once it is harmed, and nobody else', () => {
    for (const [edition, type] of [
      ['5.1', 'piercing'],
      ['5.2.1', 'force'],
    ] as const) {
      const { battle, me, foe } = bowing(edition, {}, { type: 'dragon' });
      const bow = blowOf(me.creature, 'Longbow');
      expect(shotWith(battle, bow, slaying, foe).then).toMatchObject({
        save: 'con',
        dc: 17,
        half: true,
        ifHarmed: true,
        fail: { damage: [{ dice: '6d10', type }] },
      });
      foe.creature = { ...foe.creature, type: 'giant' };
      expect(shotWith(battle, bow, slaying, foe).then).toBeUndefined();
    }
  });

  it('is shot by one left to itself at the kind it slays alone', () => {
    const shot = (type: Creature['type']) => {
      const { battle, me } = bowing('5.1', {}, { type });
      battle.pouch = { [slaying]: 1 };
      return hurts(handDoes(battle, me, 'Longbow', { targets: ['foe'] }, rolls(HIT, [4, 8], [1, 20]))).length;
    };
    expect(shot('giant')).toBe(1);
    expect(shot('dragon')).toBeGreaterThan(1);
  });

  it('has the kind it slays drawn as it is found', () => {
    expect(slayingDrawn('ammunition-of-slaying/arrow', () => 0)).toBe('ammunition-of-slaying/arrow+aberration');
    expect(slayingDrawn('ammunition-of-slaying/arrow', () => 0.34)).toBe(slaying);
    expect(slayingDrawn('ammunition-of-slaying/arrow', () => 0.999)).toBe('ammunition-of-slaying/arrow+undead');
    expect([slayingDrawn(slaying, () => 0), slayingDrawn('ammunition-1/arrow', () => 0)]).toEqual([
      slaying,
      'ammunition-1/arrow',
    ]);
  });
});

describe('finding again what was shot', () => {
  it('finds half of it, the best first, and the rest never', () => {
    const { battle, me } = bowing('5.1');
    me.quiver = { arrow: 10 };
    for (let at = 0; at < 4; at++) strew(me, 'arrow', false);
    strew(me, 'ammunition-1/arrow', false);
    expect(strewnBy(me)).toBe(2);
    expect(gatherUp(battle, me)).toEqual([{ is: 'gathers', who: 'me', found: { 'ammunition-1/arrow': 1, arrow: 1 } }]);
    expect([ownAmmoLeft(me, 'arrow'), battle.pouch, me.strewn]).toEqual([11, { 'ammunition-1/arrow': 1 }, undefined]);
    expect(gatherUp(battle, me)).toEqual([]);
  });

  it('is offered with no fight on, and no more once another has begun', () => {
    const { battle, me } = bowing('5.1');
    strew(me, 'arrow', false);
    strew(me, 'arrow', true);
    const isOffered = () => handUsesOf(battle, me).some(({ sort }) => sort === 'gather');
    expect(isOffered()).toBe(false);
    battle.leisure = true;
    expect(isOffered()).toBe(true);
    leaveStrewn(battle.fighters);
    expect(isOffered()).toBe(false);
  });
});

describe('what a monster shoots', () => {
  /** A bandit with a crossbow, by the rules of an edition. */
  function shooting(edition: RulesEdition) {
    const crossbow: AttackAction = {
      kind: 'attack',
      name: 'Light Crossbow',
      text: '',
      weapon: true,
      to: 'ranged',
      bonus: 3,
      range: [80, 320],
      hit: { damage: [{ dice: '1d8+1', type: 'piercing' }] },
    };
    const battle = battleOf(
      [
        ['foe', dummy({ id: 'bandit', actions: [crossbow] }), 5, 5],
        ['me', dummy({ hp: 900 }), 9, 5],
      ],
      { edition }
    );
    return { battle, bandit: fighterIn(battle, 'foe'), crossbow };
  }

  it('comes to so many by the older rules, and to no end by the newer', () => {
    const [older, newer] = [shooting('5.1'), shooting('5.2.1')];
    for (const { bandit } of [older, newer]) bandit.quiver = { 'Light Crossbow': 1 };
    expect(isOutOfShot(older.battle, older.bandit, older.crossbow)).toBe(false);
    for (const { bandit } of [older, newer]) bandit.quiver = { 'Light Crossbow': 20 };
    expect(isOutOfShot(older.battle, older.bandit, older.crossbow)).toBe(true);
    expect(isOutOfShot(newer.battle, newer.bandit, newer.crossbow)).toBe(false);
  });
});
