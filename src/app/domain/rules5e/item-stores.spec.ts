import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import { clothed } from '@axe/domain/rules5e/clothing';
import { RARITIES } from '@axe/domain/rules5e/gear-kit';
import {
  isOfItsWearer,
  type ItemStore,
  partOf,
  stamped,
  STORE_BACKS,
  storesIn,
  wholeOfPart,
} from '@axe/domain/rules5e/item-stores';
import { clothesAmong, gearOf, storeNamed, storesOf, withGear } from '@axe/domain/rules5e/magic-items';
import { type Creature, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { clothesOf } from '@axe/domain/rules5e/wearing';
import { heroOf } from '@axe/testing/rules5e-adventurers';

const WEEKLY: ItemStore = { most: 1, back: 'hours', hours: '168' };
const DAILY: ItemStore = { most: 3, back: 'dawn', dice: '1d3', charges: true };
const RESTED: ItemStore = { most: 1, back: 'shortRest' };

/** Everything a creature does and has about it that goes by a name. */
const doingsOf = ({ actions = [], bonus = [], reactions = [], traits = [] }: Creature) => [
  ...actions,
  ...bonus,
  ...reactions,
  ...traits,
];

describe('what something magic holds', () => {
  it('is one store by the name of the thing, or one for each part of what it does', () => {
    expect([...storesIn(DAILY, 'wand', '5.1')]).toEqual([['wand', DAILY]]);
    expect([...storesIn({ '': DAILY, horn: WEEKLY }, 'staff/Club', '5.1')]).toEqual([
      ['staff/Club', DAILY],
      ['staff/Club:horn', WEEKLY],
    ]);
  });

  it('is otherwise by an edition, or nothing, as its book has it', () => {
    const held = (edition: string): ItemStore | undefined => (edition === '5.1' ? WEEKLY : undefined);
    expect([storesIn(held, 'x', '5.1').get('x'), storesIn(held, 'x', '5.2.1').size]).toEqual([WEEKLY, 0]);
    expect(storesIn(undefined, 'x', '5.1').size).toBe(0);
  });

  it('is told by the name of a part, which is of the thing before it', () => {
    expect(wholeOfPart(partOf('staff/Club', 'horn'))).toEqual({ id: 'staff/Club', part: 'horn' });
    expect(wholeOfPart('staff/Club')).toEqual({ id: 'staff/Club', part: '' });
  });

  it('is of whoever wears it where their own rests fill it, and of the thing otherwise', () => {
    const own = STORE_BACKS.filter((back) => isOfItsWearer({ most: 1, back }));
    expect(own).toEqual(['shortRest', 'longRest']);
  });

  it('is told of on all that draws on it, by its name or by what it shares, and on nothing else', () => {
    const bare = heroOf('fighter', 1);
    const wand = { kind: 'text' as const, name: 'wand', text: '' };
    const creature: Creature = {
      ...bare,
      actions: [wand, { ...wand, name: 'other' }, { ...wand, name: 'horn', pool: 'wand' }],
      traits: [{ name: 'rest', text: '' }],
    };
    const now = stamped(
      creature,
      new Map([
        ['wand', DAILY],
        ['rest', RESTED],
      ])
    );
    expect(now.actions?.map(({ store, perDay }) => [store, perDay])).toEqual([
      [DAILY, 3],
      [undefined, undefined],
      [DAILY, 3],
    ]);
    expect(now.traits).toEqual([{ name: 'rest', text: '', store: RESTED, perDay: 1, shortRest: 'all' }]);
    expect(stamped(creature, new Map())).toBe(creature);
  });
});

describe('what the books have that is done only so often', () => {
  const ROLES: readonly AdventurerRole[] = ['wizard', 'cleric', 'fighter', 'paladin', 'druid', 'rogue'];

  it.each(RULES_EDITIONS)(
    'draws on a store its book tells of, and leaves none of those with nothing to do, by %s',
    (edition) => {
      const untold: string[] = [];
      const stores = new Set<string>();
      const drawn = new Set<string>();
      for (const role of ROLES) {
        const hero = heroOf(role, 11, edition);
        const had = new Set(doingsOf(hero).map(({ name }) => name));
        for (const id of RARITIES.flatMap((rarity) => gearOf(rarity, edition, [hero]))) {
          for (const name of storesOf(id, edition).keys()) stores.add(name);
          const wearer = withGear(clothed(hero, { ...clothesOf(hero), ...clothesAmong([id]) }, edition), [id], edition);
          for (const { back } of wearer.things ?? []) {
            if (typeof back === 'object' && 'store' in back) drawn.add(back.store);
          }
          for (const { name, lendsSlots, keepsSpells } of wearer.traits ?? []) {
            if (lendsSlots) drawn.add(partOf(name, 'spent'));
            if (keepsSpells) drawn.add(name);
          }
          for (const one of doingsOf(wearer)) {
            const store = 'store' in one ? one.store : undefined;
            if (store) drawn.add(one.pool ?? one.name);
            else if (one.perDay !== undefined && !had.has(one.name)) untold.push(`${id}: ${one.name}`);
            const isByMinutes = 'byMinutes' in one && one.byMinutes === true;
            if (isByMinutes !== (store?.minutes === true)) untold.push(`${id}: ${one.name}, in minutes`);
          }
        }
      }
      expect(untold).toEqual([]);
      expect([...stores].filter((name) => !drawn.has(name))).toEqual([]);
      expect(stores.size).toBeGreaterThan(30);
    }
  );

  it('says how much of it there is and when it comes back, each in a way there is a use for', () => {
    const odd: string[] = [];
    for (const edition of RULES_EDITIONS) {
      const party = ROLES.map((role) => heroOf(role, 11, edition));
      for (const id of new Set(RARITIES.flatMap((rarity) => gearOf(rarity, edition, party)))) {
        for (const [name, { most, back, each, hours, from, dice, minutes, last }] of storesOf(id, edition)) {
          const timed = back === 'hours' || back === 'idle';
          if (
            most < 1 ||
            (each !== undefined) !== (back === 'steady') ||
            timed !== (hours !== undefined) ||
            (from !== undefined && back !== 'hours')
          )
            odd.push(name);
          if ([dice, hours, last?.regains].some((one) => one !== undefined && !/^\d+(d\d+)?([+-]\d+)?$/.test(one))) {
            odd.push(name);
          }
          if (minutes && dice !== undefined && Number.isNaN(Number(dice))) odd.push(name);
          if (storeNamed(name, edition) === undefined) odd.push(name);
        }
      }
    }
    expect(odd).toEqual([]);
  });
});
