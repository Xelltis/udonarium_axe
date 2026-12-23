import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { berriesLeft, EATING } from '@axe/domain/rules5e/berries';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { FRESH_LARDER } from '@axe/domain/rules5e/fare';
import { doByHand, type HandOrder, handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { materialId } from '@axe/domain/rules5e/spell-materials';
import { battleOf, casterOf, dummy, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** One of the party who casts a spell, and a friend beside it, with nothing to eat or to drink but empty skins. */
function hungry(
  edition: RulesEdition,
  spell: string,
  level = rulesShelf(edition).spellOf(spell)!.level
): { battle: Battle; a: Fighter; b: Fighter } {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: level }, { hp: 90 }), 10, 10],
      ['b', dummy(), 11, 10],
    ],
    { edition }
  );
  battle.clime = { dry: true };
  battle.goods = { waterskin: 3 };
  battle.larder = { ...FRESH_LARDER, water: 0 };
  battle.purse = 5000;
  const [a, b] = battle.fighters;
  return { battle, a, b };
}

/** The key a spell is cast by with no fight on, in a way it has. */
function keyOf(battle: Battle, who: Fighter, spell: string, way?: string): string {
  return asideUsesOf(battle, who).find((use) => use.name === spell && use.way === way)!.key;
}

function cast(
  battle: Battle,
  who: Fighter,
  spell: string,
  order: Partial<HandOrder> = {},
  way?: string
): Beat[] | null {
  return doAside(battle, who, { key: keyOf(battle, who, spell, way), ...order }, rolls());
}

const had = ({ fighters }: Battle): (number | undefined)[][] => fighters.map(({ fare }) => [fare?.ate, fare?.drank]);

describe('what a spell does to what a party eats and drinks', () => {
  it('is food for a day and water for the skins by the spell that makes both', () => {
    for (const edition of EDITIONS) {
      const { battle, a } = hungry(edition, 'create-food-and-water');
      const beats = cast(battle, a, 'create-food-and-water');
      expect(beats).toContainEqual({
        is: 'works',
        who: 'a',
        name: 'create-food-and-water',
        wrought: { is: 'fed', food: 45, gallons: 30 },
      });
      expect(battle.larder).toEqual({ opened: 0, water: 12, fresh: { food: 45, left: 14400 } });
      expect(had(battle)).toEqual([
        [0, 1],
        [0, 1],
      ]);
    }
  });

  it('fills as many skins as thirty gallons do, once those who are thirsty have drunk', () => {
    const { battle, a } = hungry('5.2.1', 'create-food-and-water');
    battle.goods = { waterskin: 100 };
    cast(battle, a, 'create-food-and-water');
    expect(battle.larder?.water).toBe(240 - 2 * 8);
  });

  it('is ten gallons in a vessel, and ten more from each level of the slot above the first', () => {
    for (const edition of EDITIONS) {
      const poured = (level?: number) => {
        const { battle, a } = hungry(edition, 'create-or-destroy-water', level);
        const beats = cast(battle, a, 'create-or-destroy-water', {}, 'vessel')!;
        return [
          beats.flatMap((beat) => (beat.is === 'works' ? [beat.wrought] : [])),
          battle.larder?.water,
          had(battle),
        ];
      };
      const drunk = [
        [0, 1],
        [0, 1],
      ];
      expect(poured()).toEqual([[{ is: 'poured', gallons: 10 }], 12, drunk]);
      expect(poured(3)).toEqual([[{ is: 'poured', gallons: 30 }], 12, drunk]);
    }
  });

  it('is what is foul gone from about a place in reach', () => {
    for (const edition of EDITIONS) {
      const { battle, a } = hungry(edition, 'purify-food-and-drink');
      expect(cast(battle, a, 'purify-food-and-drink', { at: a.at + 5 })).toBeNull();
      expect(cast(battle, a, 'purify-food-and-drink', { at: a.at + 2 })).toContainEqual({
        is: 'works',
        who: 'a',
        name: 'purify-food-and-drink',
        wrought: { is: 'purified', at: a.at + 2 },
      });
    }
  });

  it('is all there is to eat and to drink that day for those at a feast', () => {
    for (const edition of EDITIONS) {
      const { battle, a } = hungry(edition, 'heroes-feast');
      battle.goods = { [materialId('gem-bowl', 1000)]: 1 };
      cast(battle, a, 'heroes-feast', { targets: ['b'] });
      expect(had(battle)).toEqual([
        [undefined, undefined],
        [1, 1],
      ]);
    }
  });

  it('is all the food there has to be that day in a berry, for whoever eats it', () => {
    for (const edition of EDITIONS) {
      const { battle, a, b } = hungry(edition, 'goodberry');
      cast(battle, a, 'goodberry');
      const eating = handUsesOf(battle, a).find(({ name }) => name === EATING)!;
      doByHand(battle, a, { key: eating.key, targets: ['b'] }, rolls());
      expect([berriesLeft(a), a.fare, b.fare?.ate, b.fare?.drank]).toEqual([9, undefined, 1, 0]);
    }
  });

  it('is nothing at all but the spell where nobody counts what they eat', () => {
    const { battle, a } = hungry('5.2.1', 'create-food-and-water');
    battle.larder = undefined;
    expect(secondsAside(battle, a, keyOf(battle, a, 'create-food-and-water'))).toBe(6);
    expect(cast(battle, a, 'create-food-and-water')).not.toBeNull();
    expect([battle.larder, a.fare]).toEqual([undefined, undefined]);
  });
});
