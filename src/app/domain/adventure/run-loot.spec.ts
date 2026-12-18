import { ADVENTURE_ZONE_IDS, adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { type LootAsked, lootOf } from '@axe/domain/adventure/run-loot';
import type { Loot } from '@axe/domain/adventure/run-pouch';
import { isOpenable, OPENED_KINDS, thingsOfLayout } from '@axe/domain/adventure/run-things';
import { ADVENTURER_ROLES, adventurerOf } from '@axe/domain/rules5e/adventurers';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { adventureFloor } from '@axe/testing/adventure-floors';
import { dummy, rulesShelf } from '@axe/testing/rules5e-fights';

const MANY = 600;
const asked = (over: Partial<LootAsked> = {}): LootAsked => {
  const { edition = '5.2.1' } = over;
  return {
    thing: { id: 'f1', kind: 'treasureChest' },
    floor: 1,
    seed: 7,
    treasure: 'plain',
    edition,
    party: ADVENTURER_ROLES.map((role) => adventurerOf(role, 2, edition)),
    spells: rulesShelf(edition).spells,
    had: [],
    ...over,
  };
};
const many = (over: Partial<LootAsked> = {}): Loot[] =>
  Array.from({ length: MANY }, (_, seed) => lootOf(asked({ seed, ...over })));
const goldOf = (found: readonly Loot[]): number => found.reduce((sum, { gold }) => sum + gold, 0) / found.length;
const sortsOf = (found: readonly Loot[], sort: string): string[] =>
  found.flatMap(({ items }) => items).filter((id) => magicItemOf(id)?.sort === sort);

describe('lootOf', () => {
  it('finds the same in the same thing of the same floor, and something else in another', () => {
    expect(lootOf(asked())).toEqual(lootOf(asked()));
    const others = [asked({ seed: 8 }), asked({ floor: 2 }), asked({ thing: { id: 'f2', kind: 'treasureChest' } })];
    for (const other of others) expect(lootOf(other)).not.toEqual(lootOf(asked()));
  });

  it('finds only what there is, in every kind of thing, on every floor and in both editions', () => {
    for (const edition of RULES_EDITIONS) {
      for (const kind of OPENED_KINDS) {
        for (const floor of [1, 6, 12, 16]) {
          const found = many({ edition, floor, thing: { id: 'f1', kind }, treasure: 'much' });
          for (const { gold, items } of found) {
            expect(Number.isInteger(gold) && gold >= 0).toBe(true);
            for (const id of items) expect(magicItemOf(id), id).not.toBeNull();
          }
          expect(found.some(({ gold, items }) => gold > 0 || items.length > 0)).toBe(true);
        }
      }
    }
  });

  it('finds gold in every chest, and the more of everything the deeper and the more lavish', () => {
    const plain = many();
    expect(plain.every(({ gold }) => gold > 0)).toBe(true);
    expect(goldOf(many({ floor: 4 }))).toBeGreaterThan(goldOf(plain) * 2);
    const [little, much] = [many({ treasure: 'little' }), many({ treasure: 'much' })];
    expect(goldOf(little)).toBeLessThan(goldOf(plain));
    expect(goldOf(much)).toBeGreaterThan(goldOf(plain));
    for (const sort of ['potion', 'gear', 'scroll']) {
      expect(sortsOf(little, sort).length, sort).toBeLessThan(sortsOf(plain, sort).length);
      expect(sortsOf(much, sort).length, sort).toBeGreaterThan(sortsOf(plain, sort).length);
    }
  });

  it('finds nothing but scrolls among books, and none of them in a barrel', () => {
    const books = many({ thing: { id: 'f1', kind: 'bookshelf' } });
    expect(goldOf(books)).toBe(0);
    expect(sortsOf(books, 'scroll').length).toBe(books.flatMap(({ items }) => items).length);
    expect(sortsOf(many({ thing: { id: 'f1', kind: 'barrel' } }), 'scroll')).toEqual([]);
  });

  it('goes harder to come by as it goes deeper', () => {
    const top = sortsOf(many({ treasure: 'much' }), 'gear');
    const deep = sortsOf(many({ treasure: 'much', floor: 16 }), 'gear');
    expect(top.some((id) => id.startsWith('weapon-3'))).toBe(false);
    expect(deep.some((id) => id.startsWith('weapon-3'))).toBe(true);
    expect(sortsOf(many(), 'potion')).not.toContain('potion-of-supreme-healing');
    expect(sortsOf(many({ floor: 16 }), 'potion')).toContain('potion-of-supreme-healing');
    expect(sortsOf(many({ floor: 16 }), 'potion')).not.toContain('potion-of-healing');
  });

  it('finds nothing nobody of the party has a use for, nor a thing to wear they have already', () => {
    const [club] = [dummy()];
    const found = many({ party: [club], treasure: 'much' });
    expect(sortsOf(found, 'scroll')).toEqual([]);
    const gear = new Set(sortsOf(found, 'gear'));
    expect(gear.has('weapon-1/Club')).toBe(true);
    expect([...gear].some((id) => id.startsWith('shield'))).toBe(false);
    const again = many({ party: [club], treasure: 'much', had: ['weapon-1/Club', 'cloak-of-protection'] });
    expect(sortsOf(again, 'gear')).not.toContain('weapon-1/Club');
    expect(sortsOf(again, 'gear')).not.toContain('cloak-of-protection');
  });
});

describe('the things to open on the floors of each place', () => {
  it('has about as many on a floor of every place, the deepest as many as the others', () => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const counts = ADVENTURE_ZONE_IDS.map((id) => {
      const { atmosphere } = adventureZoneOf(id);
      const found = seeds.map(
        (seed) => thingsOfLayout(adventureFloor(seed * 7919, atmosphere, 16).layout).filter(isOpenable).length
      );
      return found.reduce((sum, count) => sum + count, 0) / seeds.length;
    });
    const most = Math.max(...counts);
    for (const count of counts) expect(count).toBeGreaterThan(most / 2);
  });
});
