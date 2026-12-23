import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import type { Loot } from '@axe/domain/adventure/run-pouch';
import type { RunTreasure } from '@axe/domain/adventure/run-records';
import type { OpenedKind, RunThing } from '@axe/domain/adventure/run-things';
import { slayingDrawn } from '@axe/domain/rules5e/ammo';
import { RARITIES, type Rarity } from '@axe/domain/rules5e/gear-kit';
import {
  foundTogether,
  gearOf,
  HEALING_POTIONS,
  mayRead,
  potionsOf,
  rarityOfScroll,
  scrollOf,
} from '@axe/domain/rules5e/magic-items';
import { beadsDrawn } from '@axe/domain/rules5e/magic-wonders';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';

/** What a thing of a kind holds as a rule: how likely each is, and how much gold where there is any. */
interface Holding {
  readonly gold: readonly [chance: number, dice: string, times: number];
  readonly potion: number;
  readonly gear: number;
  readonly scroll: number;
}

const HOLDINGS: Readonly<Record<OpenedKind, Holding>> = {
  treasureChest: { gold: [1, '4d6', 5], potion: 0.8, gear: 0.2, scroll: 0.15 },
  sarcophagus: { gold: [0.7, '2d6', 5], potion: 0.1, gear: 0.08, scroll: 0.05 },
  coffin: { gold: [0.5, '2d6', 2], potion: 0.1, gear: 0.04, scroll: 0.03 },
  mineCart: { gold: [0.6, '3d6', 2], potion: 0.05, gear: 0.06, scroll: 0 },
  bookshelf: { gold: [0, '1', 1], potion: 0, gear: 0, scroll: 0.3 },
  wardrobe: { gold: [0.4, '2d6', 1], potion: 0.2, gear: 0.05, scroll: 0 },
  barrel: { gold: [0.35, '2d4', 1], potion: 0.12, gear: 0, scroll: 0 },
  crate: { gold: [0.35, '2d4', 1], potion: 0.12, gear: 0, scroll: 0 },
  storageJars: { gold: [0.45, '2d4', 1], potion: 0.08, gear: 0, scroll: 0 },
};

/** How much more or less likely anything is, and how much more or less gold there is, as a room has it. */
const TREASURE_TIMES: Readonly<Record<RunTreasure, number>> = { little: 0.5, plain: 1, much: 1.75 };

/** How likely something is to be of each rarity, from the commonest on, in each lot of four floors down. */
const RARITY_ODDS: readonly (readonly number[])[] = [
  [0.75, 0.23, 0.02, 0, 0],
  [0.35, 0.45, 0.18, 0.02, 0],
  [0, 0.45, 0.42, 0.13, 0],
  [0, 0.15, 0.45, 0.35, 0.05],
];
const FLOORS_A_LOT = 4;
/** How many of the potions found give hit points back. */
const HEALING_SHARE = 0.8;

/** What tells what there is in a thing. */
export interface LootAsked {
  readonly thing: Pick<RunThing, 'id'> & { readonly kind: OpenedKind };
  readonly floor: number;
  readonly seed: number;
  readonly treasure: RunTreasure;
  readonly edition: RulesEdition;
  /** Those who may have a use for it, for nothing to be found that none of them has. */
  readonly party: readonly Creature[];
  readonly spells: readonly Spell[];
  /** What they have already, of which nothing to wear is found again. */
  readonly had: readonly string[];
}

/**
 * What there is in a thing as it is opened: the same each time for the same thing of the same floor and the
 * same party. It is worked out only then, so that nothing the seats share tells what is in anything yet.
 */
export function lootOf(asked: LootAsked): Loot {
  const { thing, floor, seed, treasure } = asked;
  const draw = seededRandom(seedOf(`${seed}/${floor}/${thing.id}`));
  const times = TREASURE_TIMES[treasure];
  const { gold, potion, gear, scroll } = HOLDINGS[thing.kind];
  const has = (chance: number): boolean => draw() < chance * times;
  const [chance, dice, each] = gold;
  const deeper = 1 + (floor - 1) / 2;
  const found: Loot = {
    gold: has(chance) ? Math.max(1, Math.round(rollDice(dice, draw).total * each * deeper * times)) : 0,
    items: [
      ...(has(potion) ? [aPotion(asked, draw)] : []),
      ...(has(gear) ? [something(wornThings(asked), asked, draw)] : []),
      ...(has(scroll) ? [something(scrollsOf, asked, draw)] : []),
    ].flatMap((id) => (id === null ? [] : allFound(id, draw))),
  };
  return found;
}

/** Something as many times over as it is found together. */
export function allFound(id: string, draw: Draw): string[] {
  const dice = foundTogether(id);
  const many = dice === undefined ? 1 : Math.max(1, rollDice(dice, draw).total);
  return Array<string>(many).fill(beadsDrawn(slayingDrawn(id, draw), draw));
}

function aPotion(asked: LootAsked, draw: Draw): string | null {
  if (draw() < HEALING_SHARE) {
    const at = Math.min(HEALING_POTIONS.length - 1, RARITIES.indexOf(rarityAt(asked.floor, draw)));
    return HEALING_POTIONS[at];
  }
  const others = (rarity: Rarity, edition: RulesEdition, party: readonly Creature[]): string[] =>
    potionsOf(rarity, edition, party).filter((id) => !HEALING_POTIONS.includes(id));
  return something(others, asked, draw);
}

/** Everything to wear and to hold of a rarity that one of the party has a use for and none has on already. */
function wornThings({ had }: LootAsked): Offer {
  return (rarity, edition, party) => gearOf(rarity, edition, party).filter((id) => !had.includes(id));
}

/** Every scroll of a rarity that one of the party can make out. */
function scrollsOf(rarity: Rarity, _: RulesEdition, party: readonly Creature[], spells: readonly Spell[]): string[] {
  return spells
    .filter((spell) => rarityOfScroll(spell) === rarity && party.some((one) => mayRead(one, spell)))
    .map(scrollOf);
}

type Offer = (
  rarity: Rarity,
  edition: RulesEdition,
  party: readonly Creature[],
  spells: readonly Spell[]
) => readonly string[];

/**
 * One of what there is of a rarity drawn for the floor, or of the next rarity there is any of: a little
 * harder to come by first, as nothing to wear is common.
 */
function something(offer: Offer, { floor, edition, party, spells }: LootAsked, draw: Draw): string | null {
  const drawn = RARITIES.indexOf(rarityAt(floor, draw));
  const pick = draw();
  for (const rarity of [...RARITIES.slice(drawn, drawn + 2), ...RARITIES.slice(0, drawn).reverse()]) {
    const there = offer(rarity, edition, party, spells);
    if (there.length > 0) return there[Math.floor(pick * there.length)];
  }
  return null;
}

function rarityAt(floor: number, draw: Draw): Rarity {
  const odds = RARITY_ODDS[Math.min(RARITY_ODDS.length, Math.ceil(Math.max(1, floor) / FLOORS_A_LOT)) - 1];
  let left = draw();
  return RARITIES.find((_, at) => (left -= odds[at]) < 0) ?? 'common';
}
