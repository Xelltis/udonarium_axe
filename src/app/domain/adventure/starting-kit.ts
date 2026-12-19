import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { intoPouch, type RunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { type Rarity } from '@axe/domain/rules5e/gear-kit';
import {
  gearOf,
  gearRefusal,
  mayRead,
  potionsOf,
  rarityOfScroll,
  scrollOf,
  takenOffFor,
} from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

/**
 * What an adventurer who begins above the first level has that is magic, one thing for each line, from the
 * level it has it at: the table of the newer book for equipment at higher levels, which the older book has
 * none of and is given the same by. Each tier of the table has all the tiers below it had.
 */
const KIT: readonly (readonly [from: number, rarity: Rarity])[] = [
  [2, 'common'],
  [5, 'uncommon'],
  [11, 'common'],
  [11, 'uncommon'],
  [11, 'uncommon'],
  [11, 'rare'],
  [17, 'uncommon'],
  [17, 'rare'],
  [17, 'rare'],
  [17, 'veryRare'],
];

/** The gold of the same table, from the level it is had at: so much, and a d10 of so much more. */
const PURSES: readonly (readonly [from: number, gold: number, aPip: number])[] = [
  [5, 500, 25],
  [11, 5000, 250],
  [17, 20000, 250],
];

/** Who a kit is drawn for. */
export interface KitFor {
  /** What they are at the level they have come to, with nothing on. */
  readonly creature: Creature;
  /** What draws their choices: the same seed draws the same kit. */
  readonly seed: string;
  /** What they wear already. */
  readonly worn: readonly string[];
}

/** What is drawn for somebody: what they put on, and what goes into the pouch of the party. */
export interface Kit {
  readonly worn: readonly string[];
  readonly bag: readonly string[];
  readonly gold: number;
}

/**
 * What somebody gains that is magic on coming from one level to another, from none for one who begins: for
 * each line of the table between the two, something of its rarity they have a use for, worn where they have
 * the place and the attunement left for it, and a potion or a scroll they can read where they have not.
 */
export function kitGained(
  { creature, seed, worn }: KitFor,
  [from, to]: readonly [from: number, to: number],
  edition: RulesEdition,
  spells: readonly Spell[]
): Kit {
  const on = [...worn];
  const gained: string[] = [];
  const bag: string[] = [];
  for (const [at, [level, rarity]] of KIT.entries()) {
    if (level <= from || level > to) continue;
    const draw = seededRandom(seedOf(`${seed}/kit/${at}`));
    const pick = <T>(all: readonly T[]): T | undefined => all[Math.floor(draw() * all.length)];
    const fits = gearOf(rarity, edition, [creature]).filter(
      (id) => gearRefusal(creature, on, id, edition) === null && takenOffFor(on, id).length < 1
    );
    const wear = pick(fits);
    if (wear !== undefined) {
      on.push(wear);
      gained.push(wear);
      continue;
    }
    const scrolls = spells
      .filter((spell) => spell.level > 0 && rarityOfScroll(spell) === rarity && mayRead(creature, spell))
      .map(scrollOf);
    const carried = pick([...potionsOf(rarity, edition), ...scrolls]);
    if (carried !== undefined) bag.push(carried);
  }
  return { worn: gained, bag, gold: purseAt(to, seed) - purseAt(from, seed) };
}

function purseAt(level: number, seed: string): number {
  const at = PURSES.map(([from]) => from <= level).lastIndexOf(true);
  if (at < 0) return 0;
  const [, gold, aPip] = PURSES[at];
  const pips = 1 + Math.floor(seededRandom(seedOf(`${seed}/purse/${at}`))() * 10);
  return gold + pips * aPip;
}

/** The pouch of a party with what was drawn for one of them: on them what they wear of it, and the rest in it. */
export function kitInto(pouch: RunPouch, mark: string, { worn, bag, gold }: Kit): RunPouch {
  const held = intoPouch(pouch, { gold, items: bag });
  return worn.length < 1 ? held : { ...held, worn: { ...held.worn, [mark]: [...wornBy(held, mark), ...worn] } };
}
