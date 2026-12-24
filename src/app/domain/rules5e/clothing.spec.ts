import {
  clothed,
  isTrainedIn,
  isTrainedWithShield,
  isWillingToWear,
  lessWorn,
  shielded,
  UNTRAINED,
  UNTRAINED_SHIELD,
} from '@axe/domain/rules5e/clothing';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { type Clothes, doffingS, donningS } from '@axe/domain/rules5e/gear-armour';
import { MITHRAL, STURDY, withScore } from '@axe/domain/rules5e/gear-kit';
import type { ArmourName, ArmourTraining, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { walkOf } from '@axe/domain/rules5e/wearing';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const scoresOf = (dex: number, others = 10): number[] => [others, dex, others, others, others, others];
const told = ({ ac, wears, tags = [] }: Creature) => [ac, wears, tags];
const hindered = ({ traits = [] }: Creature): string[] => traits.map(({ name }) => name);

describe('a creature in some clothes', () => {
  const classOf = (clothes: Clothes, over: Partial<Creature> = {}, edition: RulesEdition = '5.2.1'): number =>
    clothed(dummy({ scores: scoresOf(18), ...over }), clothes, edition).ac;

  it('has the armour class of those, by as much of its dexterity as they let it have', () => {
    const armours: readonly ArmourName[] = ['leather', 'studded-leather', 'hide', 'half-plate', 'ring-mail', 'plate'];
    expect(armours.map((armour) => classOf({ armour }))).toEqual([15, 16, 14, 17, 14, 18]);
    expect(armours.map((armour) => classOf({ armour }, { scores: scoresOf(6) }))).toEqual([9, 10, 10, 13, 14, 18]);
    expect([classOf({}), classOf({ shield: true }), classOf({ armour: 'plate', shield: true })]).toEqual([14, 16, 20]);
  });

  it('goes by its own way of going without armour only as it does, and without a shield where that asks for it', () => {
    const [hardy, wise] = [
      { guard: { base: 10, by: ['con'] }, scores: [10, 14, 16, 10, 10, 10] },
      { guard: { base: 10, by: ['wis'], noShield: true }, scores: [10, 14, 10, 10, 18, 10] },
    ] as const satisfies readonly Partial<Creature>[] as readonly Partial<Creature>[];
    const each = (one: Partial<Creature>) =>
      [{}, { shield: true }, { armour: 'leather' }].map((clothes) => classOf(clothes as Clothes, one));
    expect(each(hardy)).toEqual([15, 17, 13]);
    expect(each(wise)).toEqual([16, 14, 13]);
    const skin: Partial<Creature> = { guard: { base: 13, by: [] }, scores: scoresOf(14) };
    expect(each(skin)).toEqual([15, 17, 13]);
  });

  it('is guarded the better by the style that goes by armour while it wears any', () => {
    const traits = [{ name: 'Defense', text: '' }];
    expect([classOf({}, { traits }), classOf({ armour: 'plate' }, { traits })]).toEqual([14, 19]);
  });

  it('has nothing left of what it had on before', () => {
    const plated = clothed(dummy({ tags: ['guard'], trainedIn: {} }), { armour: 'plate', shield: true }, '5.1');
    expect(told(plated)).toEqual([20, 'plate', ['guard', 'shield']]);
    expect(hindered(plated)).toEqual([UNTRAINED, UNTRAINED_SHIELD]);
    const bare = clothed(plated, {}, '5.1');
    expect([told(bare), hindered(bare)]).toEqual([[10, undefined, ['guard']], []]);
  });
});

describe('training in armour', () => {
  const inAll: ArmourTraining = { armour: 'heavy', shield: true };

  it('is in all as heavy as somebody knows, and in everything for one it is not told of', () => {
    const known = (trainedIn: ArmourTraining | undefined) =>
      (['padded', 'hide', 'ring-mail'] as const).map((armour) => isTrainedIn({ trainedIn }, armour));
    expect(known(undefined)).toEqual([true, true, true]);
    expect(known(inAll)).toEqual([true, true, true]);
    expect(known({ armour: 'medium' })).toEqual([true, true, false]);
    expect(known({ armour: 'light' })).toEqual([true, false, false]);
    expect(known({})).toEqual([false, false, false]);
    expect([undefined, inAll, {}].map((trainedIn) => isTrainedWithShield({ trainedIn }))).toEqual([true, true, false]);
  });

  it('hinders one who wears what it has not been trained in, and has its shield do nothing by the newer rules', () => {
    for (const edition of EDITIONS) {
      const one = (clothes: Clothes, trainedIn: ArmourTraining) => clothed(dummy({ trainedIn }), clothes, edition);
      expect(hindered(one({ armour: 'plate' }, { armour: 'medium' }))).toEqual([UNTRAINED]);
      expect(hindered(one({ armour: 'plate', shield: true }, inAll))).toEqual([]);
      const holding = one({ shield: true }, { armour: 'light' });
      const isOlder = edition === '5.1';
      expect([holding.ac, hindered(holding)]).toEqual(isOlder ? [12, [UNTRAINED_SHIELD]] : [10, []]);
      expect(shielded(dummy({ ac: 10, trainedIn: {} }), edition).ac).toBe(isOlder ? 12 : 10);
      expect(shielded(dummy({ ac: 10, trainedIn: inAll }), edition).ac).toBe(12);
    }
  });

  it('has a druid of the older rules wear nothing of metal', () => {
    const trainedIn: ArmourTraining = { armour: 'medium', shield: true, noMetal: true };
    const kinds = ['leather', 'hide', 'chain-shirt', 'breastplate'] as const;
    expect(kinds.filter((armour) => isWillingToWear({ trainedIn }, armour))).toEqual(['leather', 'hide']);
    expect(kinds.filter((armour) => isWillingToWear({ trainedIn: inAll }, armour))).toEqual([...kinds]);
  });
});

describe('a creature with some of what it wears off', () => {
  it('goes without the armour, the shield or both, and is as it was where it has none of that', () => {
    const plated = dummy({ wears: 'plate', ac: 20, tags: ['shield', 'guard'], scores: scoresOf(14) });
    expect(told(lessWorn(plated, ['shield'], '5.1'))).toEqual([18, 'plate', ['guard']]);
    expect(told(lessWorn(plated, ['armour'], '5.1'))).toEqual([14, undefined, ['guard', 'shield']]);
    expect(told(lessWorn(plated, ['armour', 'shield'], '5.1'))).toEqual([12, undefined, ['guard']]);
    const bare = dummy({ ac: 13 });
    expect(lessWorn(bare, ['shield'], '5.1')).toBe(bare);
    expect(lessWorn(plated, [], '5.1')).toBe(plated);
  });

  it('keeps the hide of its own as it puts its shield down', () => {
    const scaled = dummy({ ac: 17, tags: ['shield'] });
    expect(told(lessWorn(scaled, ['shield'], '5.2.1'))).toEqual([15, undefined, []]);
  });
});

describe('armour that takes more strength than one has', () => {
  const inAll: ArmourTraining = { armour: 'heavy', shield: true };
  const goes = (armour: ArmourName, strength: number, over: Partial<Creature> = {}): number => {
    const scores = [strength, 10, 10, 10, 10, 10];
    const one = clothed(dummy({ scores, trainedIn: inAll, ...over }), { armour }, '5.2.1');
    const battle = battleOf([['a', one, 1, 1]]);
    const speed = speedOf(battle, fighterIn(battle, 'a'));
    expect(walkOf(one)).toBe(speed);
    return speed;
  };

  it('slows one down by ten feet, but for the sturdy and for armour of mithral', () => {
    expect([goes('chain-mail', 12), goes('chain-mail', 13)]).toEqual([20, 30]);
    expect([goes('splint', 14), goes('plate', 14), goes('plate', 15)]).toEqual([20, 20, 30]);
    expect([goes('ring-mail', 3), goes('half-plate', 3)]).toEqual([30, 30]);
    expect(goes('plate', 8, { tags: [STURDY] })).toBe(30);
    const quick = { ...clothed(dummy({ trainedIn: inAll }), { armour: 'plate' }, '5.2.1'), tags: [MITHRAL] };
    expect(walkOf(quick)).toBe(30);
  });

  it('is easier on one who grows stronger, and heavier on one whose strength is drained', () => {
    const weak = clothed(dummy({ trainedIn: inAll }), { armour: 'plate' }, '5.2.1');
    expect([walkOf(weak), walkOf(withScore(weak, 'str', () => 21))]).toEqual([20, 30]);
    const strong = clothed(dummy({ scores: [16, 10, 10, 10, 10, 10] }), { armour: 'plate' }, '5.2.1');
    const battle = battleOf([['a', strong, 1, 1]]);
    const one = fighterIn(battle, 'a');
    expect(speedOf(battle, one)).toBe(30);
    one.effects.push({ name: 'Strength Drain', from: 'a', lowers: { str: 4 } });
    expect(speedOf(battle, one)).toBe(20);
  });

  it('is counted already in how fast the books say a monster goes in it', () => {
    expect(walkOf(dummy({ wears: 'plate', scores: scoresOf(10, 11) }))).toBe(30);
  });
});

describe('putting armour on and taking it off', () => {
  it('takes as long as the books have it, less by the older rules with help', () => {
    const suits = [{ armour: 'leather' }, { armour: 'hide' }, { armour: 'plate' }, { shield: true }] as const;
    expect(suits.map(donningS)).toEqual([60, 300, 600, 6]);
    expect(suits.map((one) => doffingS(one, '5.2.1', true))).toEqual([60, 60, 300, 6]);
    expect(suits.map((one) => doffingS(one, '5.1', true))).toEqual([30, 30, 150, 6]);
    expect(doffingS({ armour: 'plate', shield: true }, '5.1')).toBe(306);
  });
});
