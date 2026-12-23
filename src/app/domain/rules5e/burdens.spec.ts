import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { burdenOf, carriedAtMost, isLaden, isTooMuch, weightOfOwn, weightOfShared } from '@axe/domain/rules5e/burdens';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const one = (creature: Creature, edition: RulesEdition = '5.2.1'): Fighter =>
  fighterIn(battleOf([['a', creature, 5, 5]], { edition }), 'a');
const strong = (str: number, more: Partial<Creature> = {}): Creature => ({
  ...dummy(more),
  scores: [str, 10, 10, 10, 10, 10],
});
const spellOf = (id: string) => rulesShelf('5.2.1').spellOf(id);

describe('how much somebody can carry', () => {
  it('is fifteen pounds for each point of its strength, twice as much for each size it is larger than Medium', () => {
    const by = (size: Creature['size']) => carriedAtMost(one(strong(12, { size })));
    expect((['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const).map(by)).toEqual([
      90, 180, 180, 360, 720, 1440,
    ]);
  });

  it('is that of a size larger for one of a powerful build, and for a beast of burden', () => {
    const trait = { name: 'Powerful Build', text: '' };
    expect(carriedAtMost(one(strong(10, { traits: [trait] })))).toBe(300);
    expect(carriedAtMost(one(strong(10, { size: 'gargantuan', traits: [trait] })))).toBe(1200);
    expect(carriedAtMost(one(rulesShelf('5.1').monster('mule'), '5.1'))).toBe(14 * 30);
  });

  it('is twice as much for one a spell has carry so, and goes by the strength it has now', () => {
    const bull = one(strong(10));
    bull.effects.push({ name: 'enhance-ability', from: 'a', boon: { carriesTwice: true } });
    expect(carriedAtMost(bull)).toBe(300);
    const giant = one(strong(10));
    giant.effects.push({ name: 'potion', from: 'a', boon: { scores: { str: 21 } } });
    expect(carriedAtMost(giant)).toBe(315);
  });
});

describe.each(EDITIONS)('what somebody goes about with by the %s rules', (edition) => {
  it('weighs what its weapons, its ammunition, its armour and its shield do', () => {
    const pack = {
      weapons: [{ of: 'longsword', count: 1 } as const, { of: 'dagger', count: 3 } as const],
      ammo: { arrow: 40 },
    };
    const fighter = one(adventurerOf('fighter', 1, edition, { pack }), edition);
    const { tags = [] } = fighter.creature;
    fighter.creature = { ...fighter.creature, wears: 'chain-mail', tags: tags.filter((tag) => tag !== 'shield') };
    expect(weightOfOwn(fighter, edition)).toBe(3 + 3 + 2 + 55);
    fighter.creature = { ...fighter.creature, tags: [...fighter.creature.tags!, 'shield'] };
    expect(weightOfOwn(fighter, edition)).toBe(63 + 6);
    fighter.quiver = { arrow: 10 };
    expect(weightOfOwn(fighter, edition)).toBe(3 + 3 + 0.5 + 55 + 6);
  });

  it('is for one without a pack of its own what it strikes with', () => {
    const swung = (name: string) => ({ kind: 'attack', name, text: '', to: 'melee', bonus: 0, reach: 5 }) as const;
    const own = one(dummy({ actions: [swung('Longsword'), swung('Off-Hand Longsword'), swung('Bite')] }), edition);
    expect(weightOfOwn(own, edition)).toBe(6);
  });
});

describe('what a party has between them', () => {
  it('weighs a pound for fifty coins, and what each thing among it does', () => {
    const weigh = (load: Parameters<typeof weightOfShared>[0]) => weightOfShared(load, '5.2.1', spellOf);
    expect(weigh({ copper: 50 * 100 })).toBe(1);
    expect(weigh({ copper: 48 * 100 + 11 })).toBe(1);
    expect(weigh({ copper: 0, goods: { rope: 1, 'ammo/arrow': 10, 'healers-kit': 3, eyebright: 4 } })).toBe(
      5 + 0.5 + 3
    );
    expect(weigh({ copper: 0, items: { 'potion-of-healing': 2, 'spell-scroll/fireball': 1 } })).toBe(1);
  });

  it('is with what each of them goes about with against all they can carry, and more than that, or too much to drag', () => {
    const party = [one(strong(10, { actions: [] })), one(strong(4, { actions: [] }))];
    const burden = (rope: number) => burdenOf(party, { copper: 0, goods: { rope } }, '5.2.1', spellOf);
    expect([burden(0), burden(2)]).toEqual([
      { load: 0, most: 210 },
      { load: 10, most: 210 },
    ]);
    expect([burden(42), burden(43)].map(isLaden)).toEqual([false, true]);
    expect([210, 211, 0].map((more) => isTooMuch(burden(42), more))).toEqual([false, true, false]);
    expect(isTooMuch(burden(100), 0)).toBe(false);
  });
});
