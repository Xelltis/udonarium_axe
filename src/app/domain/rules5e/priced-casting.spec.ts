import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, usedUpAside } from '@axe/domain/rules5e/casting-aside';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { type HandUse, handUsesOf, mayDo } from '@axe/domain/rules5e/hand';
import { neededFor } from '@axe/domain/rules5e/leisurely';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { facing } from '@axe/testing/rules5e-adventurers';
import { casterOf, rolls } from '@axe/testing/rules5e-fights';

/** One with spells and what its party has, no fight being on, or one. */
function withGoods(spells: Readonly<Record<string, number>>, goods: Goods, edition: RulesEdition = '5.2.1') {
  const one = facing(casterOf(spells), edition);
  one.battle.goods = goods;
  return one;
}

const asides = (battle: Battle, who: Fighter, spell: string): HandUse[] =>
  asideUsesOf(battle, who).filter(({ name }) => name === spell);
const isOpen = (battle: Battle, who: Fighter, spell: string): boolean =>
  asides(battle, who, spell).some(({ isReady }) => isReady);

describe('casting what takes a material with a price', () => {
  it('has to have what the spell does not use up too, which is there for the next casting', () => {
    const { battle, me } = withGoods({ scrying: 5 }, {});
    expect(isOpen(battle, me, 'scrying')).toBe(false);
    expect(asides(battle, me, 'scrying')[0].lacks).toEqual([{ stuff: 'scrying-focus', gp: 1000 }]);
    battle.goods = { 'material/scrying-focus/1000': 1 };
    const [use] = asides(battle, me, 'scrying');
    expect([use.isReady, usedUpAside(battle, me, use.key)]).toEqual([true, []]);
    expect(isOpen(battle, me, 'scrying')).toBe(true);
  });

  it('is asked for in a fight as well, and the spell is shown with what is missing', () => {
    const { battle, me } = withGoods({ 'chromatic-orb': 1 }, { rope: 1 });
    const orbs = (): HandUse[] => handUsesOf(battle, me).filter(({ name }) => name === 'chromatic-orb');
    expect(orbs().length).toBeGreaterThan(0);
    expect(orbs().every(({ isReady, lacks }) => !isReady && lacks?.[0].stuff === 'diamond')).toBe(true);
    battle.goods = { 'material/diamond/50': 1 };
    expect(orbs().some(({ isReady }) => isReady)).toBe(true);
    expect(orbs().every(({ lacks }) => lacks === undefined)).toBe(true);
  });

  it('is asked of nobody where what the party has is not counted, and of no foe', () => {
    const { battle, me, foe } = withGoods({ scrying: 5 }, {});
    battle.goods = undefined;
    expect(isOpen(battle, me, 'scrying')).toBe(true);
    battle.goods = {};
    foe.creature = casterOf({ 'chromatic-orb': 1 });
    expect(usesOf(battle, foe, 'action').some(({ cast }) => cast?.spell.id === 'chromatic-orb')).toBe(true);
  });

  it('is asked for no spell cast out of an item, or with no materials', () => {
    const { battle, me } = withGoods({ scrying: 5 }, {});
    const action = me.creature.actions!.find((one) => one.kind === 'spells')!;
    const spell = battle.spellOf('scrying')!;
    expect(neededFor(battle, me, action, spell)).toEqual([{ stuff: 'scrying-focus', gp: 1000 }]);
    expect(neededFor(battle, me, { ...action, without: ['material'] }, spell)).toEqual([]);
    expect(neededFor(battle, me, { ...action, name: 'staff-of-power' }, spell)).toEqual([]);
  });

  it('uses up two coppers for the eyes of the dead by the newer rules', () => {
    const { battle, me, friend } = withGoods({ 'gentle-repose': 2 }, {});
    friend.hp = 0;
    friend.dead = true;
    battle.purse = 0.01;
    expect(isOpen(battle, me, 'gentle-repose')).toBe(false);
    battle.purse = 1;
    const { key } = asides(battle, me, 'gentle-repose').find(({ isReady }) => isReady)!;
    expect(doAside(battle, me, { key, targets: ['friend'] }, rolls())).not.toBeNull();
    expect(battle.purse).toBeCloseTo(0.98);
  });

  it('counts the rings of a pair that goes about under the spell as worn', () => {
    const { battle, me, friend } = withGoods({ 'warding-bond': 2 }, { 'material/platinum-ring/50': 2 });
    expect(isOpen(battle, me, 'warding-bond')).toBe(true);
    friend.effects.push({ name: 'warding-bond', from: 'me', turns: 600 });
    expect(isOpen(battle, me, 'warding-bond')).toBe(false);
    battle.goods = { 'material/platinum-ring/50': 4 };
    expect(isOpen(battle, me, 'warding-bond')).toBe(true);
  });

  it('binds by the older rules only whom the component is worth enough for, by its hit dice', () => {
    const { battle, me, foe } = withGoods({ imprisonment: 9 }, { 'material/binding-token/500': 4 }, '5.1');
    battle.leisure = true;
    const takes = (dice: string): boolean => {
      foe.creature = { ...foe.creature, hitDice: dice };
      const uses = handUsesOf(battle, me).filter(({ name, isReady }) => name === 'imprisonment' && isReady);
      expect(uses.length).toBeGreaterThan(0);
      return uses.some(({ key }) => mayDo(battle, me, { key, targets: ['foe'] }));
    };
    expect([takes('4d8+4'), takes('5d8')]).toEqual([true, false]);
  });
});
