import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HIT = [15, 20] as const;
const MISS = [2, 20] as const;
const KINDS = ['acid', 'cold', 'fire', 'lightning'];
const BOW: AttackAction = {
  kind: 'attack',
  name: 'Bow',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [80, 320],
  hit: { damage: [{ dice: '4', type: 'piercing' }] },
};

/** One with elementals about it and a foe a few cells off, with its own bow to strike with. */
function fight(cells: number, foe: Partial<Creature> = {}, id = 'a'): Battle {
  const other = id === 'a' ? 'foe' : 'a';
  const caster = casterOf({ 'conjure-minor-elementals': 4 }, { hp: 80 });
  const battle = battleOf([
    [id, { ...caster, actions: [...caster.actions!, BOW] }, 5, 10],
    [other, dummy({ hp: 80, ...foe }), 5 + cells, 10],
  ]);
  const self = fighterIn(battle, id);
  battle.turn = id;
  const use = usesOf(battle, self, 'action').find(({ cast }) => cast !== undefined)!;
  perform(battle, self, use, {}, rolls());
  self.spent.action = undefined;
  return battle;
}

/** Has the caster loose its bow at the other. */
function looses(battle: Battle, draw: Parameters<typeof perform>[4]): Beat[] {
  const self = fighterIn(battle, battle.turn);
  const other = battle.fighters.find((one) => one !== self)!;
  const use = usesOf(battle, self, 'action').find(({ action }) => action.name === 'Bow')!;
  return perform(battle, self, use, { targets: [other.id] }, draw);
}

describe('the kind of harm elementals add to an attack', () => {
  const dice = [HIT, [3, 8], [4, 8]] as const;

  it('is asked of a player as the attack is made, of the four there are, and is what the hit deals', () => {
    const { done, asked } = askedThrough(() => fight(2), looses, rolls(...dice), ['cold']);
    expect(asked).toMatchObject([
      { who: 'a', about: { name: 'conjure-minor-elementals', at: 'foe' }, options: KINDS.map((id) => ({ id })) },
    ]);
    expect(dealtTo(done, 'foe')).toEqual({ piercing: 4, cold: 7 });
  });

  it('is asked before the roll, so that it is picked for one that misses as well', () => {
    const { done, asked } = askedThrough(() => fight(2), looses, rolls(MISS), ['fire']);
    expect(asked).toHaveLength(1);
    expect(dealtTo(done, 'foe')).toEqual({});
  });

  it('is none to one more than 15 feet away, and nobody is asked', () => {
    const near = askedThrough(() => fight(3), looses, rolls(...dice), ['acid']);
    expect(dealtTo(near.done, 'foe')).toEqual({ piercing: 4, acid: 7 });
    expect(askedThrough(() => fight(3), looses, rolls(MISS), ['acid']).asked).toHaveLength(1);
    const far = askedThrough(() => fight(4), looses, rolls(...dice), ['acid']);
    expect(far.asked).toEqual([]);
    expect(dealtTo(far.done, 'foe')).toEqual({ piercing: 4 });
  });

  it('is what hurts the other most where the caster picks for itself', () => {
    const battle = fight(2, { resists: ['acid', 'cold'], immune: ['fire'] }, 'foe');
    expect(dealtTo(looses(battle, rolls(...dice)), 'a')).toEqual({ piercing: 4, lightning: 7 });
    const weak = fight(2, { vulnerable: ['cold'] }, 'foe');
    expect(dealtTo(looses(weak, rolls(...dice)), 'a')).toEqual({ piercing: 4, cold: 14 });
  });
});
