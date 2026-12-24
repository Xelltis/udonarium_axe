import { kitGained, kitInto } from '@axe/domain/adventure/starting-kit';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { mostAttunedOf } from '@axe/domain/rules5e/device-lore';
import { gearRefusal, isAttuned, isMagicArm, magicItemOf, mayRead, takenOffFor } from '@axe/domain/rules5e/magic-items';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const ROLES: readonly AdventurerRole[] = ['fighter', 'cleric', 'rogue', 'wizard'];

function kitOf(role: AdventurerRole, level: number, edition: RulesEdition, seed = 'a', from = 0) {
  const { spells } = rulesShelf(edition);
  const creature = adventurerOf(role, level, edition, { spells, seed });
  return { creature, kit: kitGained({ creature, seed, worn: [] }, [from, level], edition, spells) };
}

describe('what an adventurer of a higher level begins with', () => {
  it('is nothing at the first level', () => {
    expect(kitOf('fighter', 1, '5.2.1').kit).toEqual({ worn: [], bag: [], gold: 0 });
  });

  it('is as many things as the table gives the tier of the level, and its gold', () => {
    for (const edition of RULES_EDITIONS) {
      for (const role of ROLES) {
        const many = (level: number): number => {
          const { worn, bag } = kitOf(role, level, edition).kit;
          return worn.length + bag.length;
        };
        expect([2, 4, 5, 10, 11, 16, 17, 20].map(many), `${edition} ${role}`).toEqual([1, 1, 2, 2, 6, 6, 10, 10]);
      }
    }
    const gold = (level: number): number => kitOf('fighter', level, '5.2.1').kit.gold;
    expect(gold(4)).toBe(0);
    for (const [level, least, aPip] of [
      [5, 500, 25],
      [11, 5000, 250],
      [20, 20000, 250],
    ]) {
      expect(gold(level)).toBeGreaterThanOrEqual(least + aPip);
      expect(gold(level)).toBeLessThanOrEqual(least + 10 * aPip);
      expect((gold(level) - least) % aPip).toBe(0);
    }
  });

  it('is worn only where it is of use, there is a place for it, and no more is attuned to than may be', () => {
    for (const edition of RULES_EDITIONS) {
      for (const role of ROLES) {
        for (const seed of ['a', 'b', 'c']) {
          const { creature, kit } = kitOf(role, 20, edition, seed);
          const on: string[] = [];
          for (const id of kit.worn) {
            expect(gearRefusal(creature, on, id, edition), `${edition} ${role} ${seed} ${id}`).toBeNull();
            expect(takenOffFor(on, id)).toEqual([]);
            on.push(id);
          }
          expect(on.filter((id) => isAttuned(id, edition)).length).toBeLessThanOrEqual(
            mostAttunedOf(creature, edition)
          );
          expect(kit.worn.length, `${edition} ${role} ${seed}`).toBeGreaterThan(0);
          for (const id of kit.bag) expect(magicItemOf(id)?.sort, id).not.toBe('gear');
          const kinds = kit.worn.filter(isMagicArm).map((id) => magicItemOf(id)?.of || id);
          expect(kinds, `${edition} ${role} ${seed}`).toEqual([...new Set(kinds)]);
        }
      }
    }
  });

  it('is the same for the same seed, and gained tier by tier as the levels are come to', () => {
    expect(kitOf('wizard', 17, '5.2.1', 'x').kit).toEqual(kitOf('wizard', 17, '5.2.1', 'x').kit);
    const seeds = ['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => JSON.stringify(kitOf('wizard', 17, '5.2.1', seed).kit));
    expect(new Set(seeds).size).toBeGreaterThan(1);

    const { spells } = rulesShelf('5.2.1');
    const creature = adventurerOf('fighter', 11, '5.2.1', { spells, seed: 'a' });
    const first = kitGained({ creature, seed: 'a', worn: [] }, [0, 10], '5.2.1', spells);
    const then = kitGained({ creature, seed: 'a', worn: first.worn }, [10, 11], '5.2.1', spells);
    expect(first.worn.length + first.bag.length).toBe(2);
    expect(then.worn.length + then.bag.length).toBe(4);
    expect(then.worn.some((id) => first.worn.includes(id))).toBe(false);
    expect(first.gold + then.gold).toBe(kitOf('fighter', 11, '5.2.1').kit.gold);
    expect(kitGained({ creature, seed: 'a', worn: [] }, [5, 10], '5.2.1', spells)).toEqual({
      worn: [],
      bag: [],
      gold: 0,
    });
  });

  it('has a weapon with nine lives to steal with as many left as the dice come to, and tells of nothing else', () => {
    const { spells } = rulesShelf('5.1');
    const creature = adventurerOf('fighter', 20, '5.1', { spells, seed: 'a' });
    const kits = Array.from({ length: 300 }, (_, at) =>
      kitGained({ creature, seed: `s${at}`, worn: [] }, [16, 20], '5.1', spells)
    );
    const stealers = kits.flatMap(({ worn, stands = {} }) => {
      expect(Object.keys(stands).filter((id) => !worn.includes(id))).toEqual([]);
      return worn.filter((id) => id.startsWith('nine-lives-stealer')).map((id) => 9 - (stands[id]?.[id].used ?? 0));
    });
    expect(new Set(stealers).size).toBeGreaterThan(1);
    expect(Math.min(...stealers)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...stealers)).toBeLessThanOrEqual(9);
  });

  it.each(RULES_EDITIONS.flatMap((edition) => ROLES.map((role) => [role, edition] as const)))(
    'has no scroll in it but one its adventurer can read: a %s, %s',
    (role, edition) => {
      const { spells } = rulesShelf(edition);
      const scrolls = Array.from({ length: 40 }, (_, at) => `s${at}`).flatMap((seed) => {
        const { creature, kit } = kitOf(role, 20, edition, seed);
        const read = kit.bag.map(magicItemOf).filter((item) => item?.sort === 'scroll');
        const lost = read.filter(
          (item) =>
            !mayRead(
              creature,
              spells.find(({ id }) => id === item!.of)!
            )
        );
        expect(lost.map((item) => item!.id)).toEqual([]);
        return read;
      });
      expect(scrolls.length > 0).toBe(role !== 'fighter');
    }
  );

  it('draws each thing by itself, whatever was drawn before it', () => {
    const { spells } = rulesShelf('5.2.1');
    const creature = adventurerOf('fighter', 11, '5.2.1', { spells, seed: 'a' });
    const after = new Map<string, Set<string>>();
    for (let at = 0; at < 300; at++) {
      const seed = `s${at}`;
      const [first] = kitGained({ creature, seed, worn: [] }, [4, 5], '5.2.1', spells).worn;
      if (first === undefined) continue;
      const [next] = kitGained({ creature, seed, worn: [first] }, [10, 11], '5.2.1', spells).worn;
      if (next !== undefined) after.set(first, (after.get(first) ?? new Set()).add(next));
    }
    expect(Math.max(...[...after.values()].map(({ size }) => size))).toBeGreaterThan(2);
  });

  it('goes on its adventurer over what they wear already, and into the pouch with what is there', () => {
    const held = { gold: 10, items: { 'potion-of-healing': 1 }, worn: { a: ['x'], b: ['y'] } };
    const pouch = kitInto(held, 'a', { worn: ['z'], bag: ['potion-of-healing'], gold: 5 }, '5.2.1');
    expect(pouch.worn).toEqual({ a: ['x', 'z'], b: ['y'] });
    expect(pouch.gold).toBe(15);
    expect(pouch.items).toEqual({ 'potion-of-healing': 2 });
    expect(kitInto(held, 'c', { worn: [], bag: [], gold: 0 }, '5.2.1').worn).toEqual(held.worn);
  });
});
