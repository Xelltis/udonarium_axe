import { ANIMATED_IMMUNE } from '@axe/domain/rules5e/animated-things';
import type { Creature, CreatureSize } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE, CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';

/** What a thing somebody is turned into may be made of, by how it holds up. */
interface Stuff {
  readonly ac: number;
  /** Whether it breaks as easily as the books' fragile things do, rather than as their resilient ones. */
  readonly frail?: true;
}

/** The stuffs of the books, each with the armour class it gives a thing, the same in both of them. */
const STUFFS = {
  cloth: { ac: 11, frail: true },
  glass: { ac: 13, frail: true },
  wood: { ac: 15 },
  stone: { ac: 17 },
  iron: { ac: 19 },
  mithral: { ac: 21 },
  adamantine: { ac: 23 },
} as const satisfies Readonly<Record<string, Stuff>>;

/** What a thing somebody is turned into is made of. */
export type ThingStuff = keyof typeof STUFFS;

/** The sizes the books tell of things of, each with the hit points and the dice of a fragile one and a resilient one. */
const THINGS = {
  tiny: { frail: [2, '1d4'], firm: [5, '2d4'] },
  small: { frail: [3, '1d6'], firm: [10, '3d6'] },
  medium: { frail: [4, '1d8'], firm: [18, '4d8'] },
  large: { frail: [5, '1d10'], firm: [27, '5d10'] },
} as const;

type ThingSize = keyof typeof THINGS;

/** What the id of a thing somebody is turned into begins with, its size and its stuff coming after. */
const THING = 'thing';

/** What a thing somebody is turned into is, by its id, or null for any other id. */
export function readTurnedThing(id: string): { size: ThingSize; stuff: ThingStuff } | null {
  const [head, size, stuff] = id.split('-');
  if (head !== THING || !(size in THINGS) || !(stuff in STUFFS)) return null;
  return { size: size as ThingSize, stuff: stuff as ThingStuff };
}

/**
 * The stat block of a thing somebody has been turned into, by its id: of so much armour class as its stuff gives it, and
 * as many hit points as one of its size has, which moves nowhere, does nothing, and takes no poison and no harm to a
 * mind it has not. Nothing for any other id.
 */
export function turnedThingOf(id: string): Creature | undefined {
  const thing = readTurnedThing(id);
  if (!thing) return undefined;
  const { size, stuff } = thing;
  const { ac, frail }: Stuff = STUFFS[stuff];
  const [hp, hitDice] = THINGS[size][frail ? 'frail' : 'firm'];
  return {
    id,
    name: `${size[0].toUpperCase()}${size.slice(1)} ${stuff} thing`,
    size,
    type: 'construct',
    alignment: 'unaligned',
    ac,
    initiative: -5,
    hp,
    hitDice,
    speed: { walk: 0 },
    scores: [1, 1, 10, 1, 1, 1],
    saves: [-5, -5, 0, -5, -5, -5],
    passivePerception: 0,
    immune: ['poison', 'psychic'],
    conditionImmune: ANIMATED_IMMUNE.filter((one) => one !== 'prone'),
    cr: 0,
    xp: 0,
  };
}

/** The things a creature of a size may be turned into, none of them larger than it is, the hardest to break first. */
export function turnedThingsFor(size: CreatureSize): Creature[] {
  const most = CREATURE_SIZES.indexOf(size);
  const sizes = (Object.keys(THINGS) as ThingSize[]).filter((one) => CREATURE_SIZES.indexOf(one) <= most);
  return sizes
    .flatMap((one) => Object.keys(STUFFS).flatMap((stuff) => turnedThingOf(`${THING}-${one}-${stuff}`) ?? []))
    .sort((a, b) => b.hp - a.hp || b.ac - a.ac || CELLS_OF_SIZE[a.size] - CELLS_OF_SIZE[b.size]);
}
