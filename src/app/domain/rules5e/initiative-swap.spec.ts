import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle } from '@axe/domain/rules5e/battle';
import { swapInitiative, swappersOf } from '@axe/domain/rules5e/initiative-swap';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

describe('changing places in the order', () => {
  const made = (role: 'fighter' | 'wizard', level = 5, edition: RulesEdition = '5.2.1'): Creature =>
    adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells });

  /** A fight of one with the feat, two friends and an enemy, what each rolled as given. */
  function order(
    rolled: { me: number; friend: number; far: number; foe: number },
    { me = made('fighter'), friend = dummy(), change = (_battle: Battle): void => {} } = {}
  ): () => Battle {
    return () => {
      const battle = battleOf([
        ['me', me, 1, 1],
        ['friend', friend, 1, 2],
        ['far', dummy(), 1, 9],
        ['foe', dummy(), 20, 1],
      ]);
      fighterIn(battle, 'far').side = 'party';
      for (const [id, total] of Object.entries(rolled)) fighterIn(battle, id).initiative = total;
      change(battle);
      return battle;
    };
  }

  const ROLLED = { me: 18, friend: 7, far: 12, foe: 10 };
  const swap = (battle: Battle) => swapInitiative(battle, fighterIn(battle, 'me'));
  const rolledIn = (battle: Battle) => battle.fighters.map(({ initiative }) => initiative);
  const inTheWay = (id: string) => (battle: Battle) => {
    fighterIn(battle, id).effects.push({ name: 'x', from: 'foe', condition: 'incapacitated' });
  };

  it('asks whoever has the feat for an ally, and the ally whether it is willing, and has each go by the other’s roll', () => {
    const { done, battle, asked } = askedThrough(order(ROLLED), swap, () => 0.5, ['friend', 'swap']);
    expect(asked.map(({ who, about }) => [who, about])).toEqual([
      ['me', { is: 'order', who: 'me', total: 18 }],
      ['friend', { is: 'order', who: 'me', total: 18, at: 'friend' }],
    ]);
    expect(asked[0].options.map(({ who, initiative }) => [who, initiative])).toEqual([
      ['far', 12],
      ['friend', 7],
    ]);
    expect(done).toEqual([{ is: 'swap', who: 'me', with: 'friend' }]);
    expect(rolledIn(battle)).toEqual([7, 18, 12, 10]);
  });

  it('leaves everybody where they are for one who lets it be, or an ally who is not willing', () => {
    for (const picks of [[PASS], ['friend', PASS]]) {
      const { done, battle, asked } = askedThrough(order(ROLLED), swap, () => 0.5, picks);
      expect([done, rolledIn(battle), asked.length]).toEqual([[], [18, 7, 12, 10], picks.length]);
    }
  });

  it('is for neither one who cannot act nor an ally who cannot', () => {
    expect(swappersOf(order(ROLLED)())).toEqual(['me']);
    const stunned = order(ROLLED, { change: inTheWay('me') });
    expect(swappersOf(stunned())).toEqual([]);
    expect(askedThrough(stunned, swap, () => 0.5, ['friend']).asked).toEqual([]);
    const { asked } = askedThrough(order(ROLLED, { change: inTheWay('friend') }), swap, () => 0.5);
    expect(asked[0].options.map(({ id }) => id)).toEqual(['far']);
  });

  it('is nothing to those whose rolls are all the same, nor to one by the earlier rules', () => {
    expect(swappersOf(order({ me: 9, friend: 9, far: 9, foe: 3 })())).toEqual([]);
    expect(swappersOf(order(ROLLED, { me: made('fighter', 5, '5.1') })())).toEqual([]);
  });

  it('has one left to itself let an ally who casts over an area act before an enemy that would have been first', () => {
    const friend = made('wizard');
    const itself = (rolled: typeof ROLLED, all = {}) => {
      const battle = order(rolled, all)();
      return swap(battle).length > 0;
    };
    expect(itself(ROLLED, { friend })).toBe(true);
    expect(itself(ROLLED)).toBe(false);
    expect(itself({ ...ROLLED, foe: 5 }, { friend })).toBe(false);
    expect(itself({ ...ROLLED, foe: 19 }, { friend })).toBe(false);
    expect(itself({ ...ROLLED, me: 6 }, { friend })).toBe(false);
  });
});
