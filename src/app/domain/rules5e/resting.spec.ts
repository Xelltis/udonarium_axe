import type { Fighter } from '@axe/domain/rules5e/battle';
import { GONE } from '@axe/domain/rules5e/conditions';
import { HIT_DICE } from '@axe/domain/rules5e/hit-dice';
import {
  clearAfterFight,
  giveSlotsBack,
  hasRestedLong,
  hasSpentSlots,
  mendByRest,
  restingByItself,
  restLong,
  restShort,
} from '@axe/domain/rules5e/resting';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

/** One of a party by itself. */
function lone(creature: Creature): Fighter {
  return fighterIn(battleOf([['me', creature, 0, 0]], { edition: '5.2.1' }), 'me');
}

describe('spent slots given back', () => {
  it('are of the highest level first, as many as a share of all of them comes to, rounded up', () => {
    const me = lone(casterOf({ light: 0, 'magic-missile': 1, web: 2 }));
    const [slots] = (me.creature.actions ?? []).flatMap((one) => (one.kind === 'spells' ? [one.slots ?? {}] : []));
    const all = Object.values(slots).reduce((sum, many) => sum + many, 0);
    me.used = { 'slot:1': slots['1'], 'slot:2': 1 };
    const back = giveSlotsBack(me, 3 / all);
    expect(back).toEqual([
      { level: 2, count: 1 },
      { level: 1, count: 2 },
    ]);
    expect(me.used).toEqual({ 'slot:1': slots['1'] - 2, 'slot:2': 0 });
    expect(hasSpentSlots(me)).toBe(true);
    expect(giveSlotsBack(me, 1)).toEqual([{ level: 1, count: slots['1'] - 2 }]);
    expect([giveSlotsBack(me, 1), hasSpentSlots(me)]).toEqual([[], false]);
  });

  it('are none of those that are for something of their own', () => {
    const me = lone(
      dummy({ actions: [{ kind: 'spells', name: 'Rite', text: '', apart: 'pact', slots: { 1: 2 }, spells: [] }] })
    );
    me.used = { 'slot:1': 1 };
    expect(giveSlotsBack(me, 1)).toEqual([]);
  });
});

describe('hours of a long rest', () => {
  it('are the whole of one to somebody who needs but some of them', () => {
    const elf = lone(
      dummy({
        traits: [
          { name: 'Trance', text: '', restsIn: 4 },
          { name: 'Other', text: '' },
        ],
      })
    );
    expect([hasRestedLong(elf, 3), hasRestedLong(elf, 4)]).toEqual([false, true]);
    expect(hasRestedLong(lone(dummy({ traits: [{ name: 'Other', text: '' }] })), 7)).toBe(false);
  });
});

describe('hit points a rest gives back', () => {
  it('are no more than the most somebody has, and end what lasts till it has any back', () => {
    const me = lone(dummy());
    me.effects = [{ name: 'gear/caltrops', from: 'me', boon: { slows: 10, tillMended: true } }];
    me.hp = me.maxHp;
    mendByRest(me, me.maxHp + 5);
    expect([me.hp, me.effects.length]).toEqual([me.maxHp, 1]);
    me.hp = me.maxHp - 3;
    mendByRest(me, me.maxHp - 1);
    expect([me.hp, me.effects.length]).toEqual([me.maxHp - 1, 0]);
  });
});

describe('hit dice of one who rests', () => {
  /** Somebody forty short of its hit points, with dice of eight sides that all come up threes. */
  const rested = (is: Partial<Creature>, dice: number): number => {
    const me = lone(dummy({ hp: 90, hitDice: '20d8', ...is }));
    me.hp = 50;
    const choices = { ...restingByItself(() => 0), throwDie: () => 3 };
    restShort(me, () => 0, { ...choices, rollsOn: (_, { faces }) => faces.length < dice });
    return me.hp - 50;
  };

  it('give back twice as much to one whose wounds something closes', () => {
    const traits: Creature['traits'] = [{ name: 'Closer', text: '', does: 'woundCloser' }];
    expect([rested({}, 2), rested({ traits }, 2)]).toEqual([6, 12]);
  });

  it('are rolled by one left to itself as long as half of what a die is good for is missing', () => {
    const { rollsOn } = restingByItself(() => 0);
    const me = lone(dummy());
    const ahead = { sides: 8, left: 3, maxHp: 90, worth: 6, faces: [] };
    expect([rollsOn(me, { ...ahead, hp: 87 }), rollsOn(me, { ...ahead, hp: 88 })]).toEqual([true, false]);
  });
});

describe('a long rest', () => {
  it('does nothing for the dead or the fallen, and gives back one hit die at least by the older book', () => {
    for (const lies of [{ hp: 0 }, { dead: true }])
      expect(restLong(Object.assign(lone(dummy()), lies), '5.1')).toBe(false);
    const me = lone(dummy({ hitDice: '5d8' }));
    me.used = { [HIT_DICE]: 5 };
    expect(restLong(me, '5.1')).toBe(true);
    expect(me.used).toEqual({ [HIT_DICE]: 3 });
  });
});

describe('what a fight leaves', () => {
  it('is no death save for one who is up, while whoever lies dying goes on as it was', () => {
    const [up, down] = [1, 0].map((hp) => Object.assign(lone(dummy()), { hp, saved: 1, failed: 2 }));
    clearAfterFight([up, down]);
    expect([up.saved, up.failed, down.saved, down.failed]).toEqual([undefined, undefined, 1, 2]);
  });

  it('is nobody out of the world but those sent off for good', () => {
    const [here, off] = [lone(dummy()), lone(dummy())];
    for (const one of [here, off]) one.gone = true;
    off.effects.push({ name: GONE, from: 'x', until: 'cured' });
    clearAfterFight([here, off]);
    expect([here.gone, off.gone]).toEqual([undefined, true]);
  });
});
