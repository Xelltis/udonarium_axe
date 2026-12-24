import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { attunedTo } from '@axe/domain/adventure/run-gear';
import { allFound } from '@axe/domain/adventure/run-loot';
import { intoPouch, type RunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { type Rarity } from '@axe/domain/rules5e/gear-kit';
import { asFound, type ItemState } from '@axe/domain/rules5e/item-charges';
import {
  gearOf,
  gearRefusal,
  isAttuned,
  isMagicArm,
  magicItemOf,
  mayRead,
  potionsOf,
  rarityOfScroll,
  scrollOf,
  takenOffFor,
} from '@axe/domain/rules5e/magic-items';
import { beadsDrawn } from '@axe/domain/rules5e/magic-wonders';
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
  /** What they are attuned to already, worn or not; what of that they wear has to be, where it is not told. */
  readonly attuned?: readonly string[];
}

/** What is drawn for somebody: what they put on, and what goes into the pouch of the party. */
export interface Kit {
  readonly worn: readonly string[];
  readonly bag: readonly string[];
  readonly gold: number;
  /** How those of what they put on stand that are not as good as new, by what they go by (see `asFound`). */
  readonly stands?: Readonly<Record<string, ItemState>>;
}

/**
 * What somebody gains that is magic on coming from one level to another, from none for one who begins: for
 * each line of the table between the two, something of its rarity they have a use for, worn where they have
 * the place and the attunement left for it, and a potion or a scroll they can read where they have not.
 */
export function kitGained(
  { creature, seed, worn, attuned = [] }: KitFor,
  [from, to]: readonly [from: number, to: number],
  edition: RulesEdition,
  spells: readonly Spell[]
): Kit {
  const on = [...worn];
  const apart = attuned.filter((id) => !worn.includes(id)).length;
  const gained: string[] = [];
  const bag: string[] = [];
  const stands: Record<string, ItemState> = {};
  for (const [at, [level, rarity]] of KIT.entries()) {
    if (level <= from || level > to) continue;
    const draw = seededRandom(seedOf(`${seed}/kit/${at}`));
    const pick = <T>(all: readonly T[]): T | undefined => all[Math.floor(draw() * all.length)];
    const fits = gearOf(rarity, edition, [creature]).filter(
      (id) =>
        gearRefusal(creature, on, id, edition, apart) === null && takenOffFor(on, id).length < 1 && !isAsArmed(on, id)
    );
    const picked = pick(fits);
    if (picked !== undefined) {
      const wear = beadsDrawn(picked, draw);
      on.push(wear);
      gained.push(wear);
      const state = asFound(wear, edition, draw, spells);
      if (state) stands[wear] = state;
      continue;
    }
    const scrolls = spells
      .filter((spell) => rarityOfScroll(spell) === rarity && mayRead(creature, spell))
      .map(scrollOf);
    const carried = pick([...potionsOf(rarity, edition, [creature]), ...scrolls]);
    if (carried !== undefined) bag.push(...allFound(carried, draw));
  }
  const gold = purseAt(to, seed) - purseAt(from, seed);
  return { worn: gained, bag, gold, ...(Object.keys(stands).length > 0 ? { stands } : {}) };
}

/** Whether something is a magic weapon of a kind somebody has a magic one of already. */
function isAsArmed(worn: readonly string[], id: string): boolean {
  const kindOf = (one: string): string => (isMagicArm(one) ? (magicItemOf(one)?.of ?? '') : '');
  const kind = kindOf(id);
  return kind !== '' && worn.some((one) => kindOf(one) === kind);
}

function purseAt(level: number, seed: string): number {
  const at = PURSES.map(([from]) => from <= level).lastIndexOf(true);
  if (at < 0) return 0;
  const [, gold, aPip] = PURSES[at];
  const pips = 1 + Math.floor(seededRandom(seedOf(`${seed}/purse/${at}`))() * 10);
  return gold + pips * aPip;
}

/**
 * The pouch of a party with what was drawn for one of them: on them what they wear of it, attuned to it where it has to
 * be, and the rest in it. They have had it for a while, so that they know what all of it is.
 */
export function kitInto(pouch: RunPouch, mark: string, { worn, bag, gold }: Kit, edition: RulesEdition): RunPouch {
  const held = intoPouch(pouch, { gold, items: bag });
  if (worn.length < 1) return held;
  const { attuned } = held;
  const more = worn.filter((id) => isAttuned(id, edition));
  return {
    ...held,
    worn: { ...held.worn, [mark]: [...wornBy(held, mark), ...worn] },
    ...(attuned && more.length > 0
      ? { attuned: { ...attuned, [mark]: [...attunedTo(held, mark, edition), ...more] } }
      : {}),
  };
}
