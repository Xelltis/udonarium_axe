import { adventurersFrom } from '@axe/domain/adventure/adventurers-kept';
import type { HeroKey } from '@axe/domain/adventure/rules-key';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { rulesShelf } from '@axe/testing/rules5e-fights';

describe('adventurersFrom()', () => {
  const { spells } = rulesShelf('5.2.1');
  const FIGHTER: HeroKey = { edition: '5.2.1', role: 'fighter', level: 3, seed: 'k2x9' };

  it('hands out the one the rules make, and the same one as long as what tells of it stays the same', () => {
    const adventurer = adventurersFrom(spells);
    const one = adventurer(FIGHTER);

    expect(one).toEqual(adventurerOf('fighter', 3, '5.2.1', { spells, seed: 'k2x9' }));
    expect(adventurer({ ...FIGHTER })).toBe(one);
  });

  it('tells apart those of another level, seed or choice, and one in other clothes or in none', () => {
    const adventurer = adventurersFrom(spells);
    const all = [
      adventurer(FIGHTER),
      adventurer({ ...FIGHTER, level: 4 }),
      adventurer({ ...FIGHTER, seed: 'other' }),
      adventurer({ ...FIGHTER, picks: { people: 'elf' } }),
      adventurer(FIGHTER, { armour: null }),
      adventurer(FIGHTER, { shield: false }),
    ];

    expect(new Set(all).size).toBe(all.length);
    expect(adventurer(FIGHTER, { armour: null }).ac).toBe(
      adventurerOf('fighter', 3, '5.2.1', { spells, seed: 'k2x9', clothes: { armour: null } }).ac
    );
  });

  it('lets go of the one asked for longest ago once it keeps too many', () => {
    const adventurer = adventurersFrom(spells);
    const [first, second] = [adventurer(FIGHTER), adventurer({ ...FIGHTER, seed: 'second' })];
    for (let at = 0; at < 62; at++) adventurer({ ...FIGHTER, level: 1, seed: `${at}` });
    expect(adventurer(FIGHTER)).toBe(first);
    adventurer({ ...FIGHTER, level: 1, seed: 'one more' });

    expect(adventurer(FIGHTER)).toBe(first);
    expect(adventurer({ ...FIGHTER, seed: 'second' })).not.toBe(second);
  });
});
