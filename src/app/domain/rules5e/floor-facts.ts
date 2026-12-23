import { type Battle, type Fighter, homeOf, isHere, isUp } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  hasLine,
} from '@axe/domain/rules5e/battle-ground';
import { isUnfound } from '@axe/domain/rules5e/closed-minds';
import { cellsToward, compassOf, type CompassWay, headingTo } from '@axe/domain/rules5e/compelled';
import { CREATURE_TYPES, type CreatureType } from '@axe/domain/rules5e/creature-types';
import { weaponsOn } from '@axe/domain/rules5e/dropped-weapons';
import type { DragonKind } from '@axe/domain/rules5e/gear-kit';
import type { Veiled } from '@axe/domain/rules5e/rules-data';
import { isSet, type Snare, type SnareKind } from '@axe/domain/rules5e/snares';
import { type WeaponId, weaponNamed } from '@axe/domain/rules5e/weapons';

/** What there is on a floor besides those on it that a spell may tell of, each as what it is asked after by. */
export const SOUGHT_THINGS = [
  'stairs',
  'riches',
  'foes',
  'traps',
  'treasureChest',
  'sarcophagus',
  'coffin',
  'mineCart',
  'bookshelf',
  'wardrobe',
  'barrel',
  'crate',
  'storageJars',
  'lever',
  'holyFountain',
  'shrine',
  'keg',
  'tree',
  'water',
  'mighty',
] as const;
/** What a spell may be asked after: a thing, those the party has not dealt with yet, or a kind of creature. */
export type Sought = (typeof SOUGHT_THINGS)[number] | CreatureType;

/**
 * What a spell looks for: anything it may be asked after, a kind of creature by its id, a dragon of a kind, however old,
 * somebody by theirs, or a weapon of a kind, that of one creature alone where it is said whose.
 */
export type Quarry =
  | Sought
  | { readonly kind: string }
  | { readonly dragon: DragonKind }
  | { readonly one: string }
  | { readonly arm: WeaponId; readonly of?: string };

/** The kinds of creature a priest calls mighty, and how hard they are to fight at the least. */
const MIGHTY: readonly CreatureType[] = ['celestial', 'elemental', 'fey', 'fiend', 'undead'];
const MIGHTY_CR = 10;

/** The traps nobody set to do harm: a keg that merely stands there, what a quake or a spell opened, and filth. */
const NO_TRAPS: readonly SnareKind[] = ['keg', 'fissure', 'opening', 'filth'];

/** A thing on a floor nobody has done yet with what there is to do with it. */
export interface FloorThing {
  readonly id: string;
  /** What kind of thing it is, as the adventure calls it. */
  readonly kind: string;
  readonly cells: readonly number[];
  /** Whether it is magic itself, or something in it is. */
  readonly magic?: 'itself' | 'within';
  /** Whether it is hallowed by magic. */
  readonly hallowed?: true;
  /** Whether there is anything in it worth having. */
  readonly riches?: true;
  /** Whether a needle with poison on it is set in its lock, which nobody knows of. */
  readonly needle?: true;
  /** Whether what one drinks of it gives one a sickness, which nobody knows of. */
  readonly foul?: true;
  /** Whether a hand of magic may open or pull it. */
  readonly handy?: true;
}

/** What a floor holds that only whoever runs the adventure knows, as far as a spell may tell of it. */
export interface FloorFacts {
  /** What stands on it, worked out only as it is asked for. */
  readonly things: () => readonly FloorThing[];
  /** The cells its shut doors stand on. */
  readonly doors: ReadonlySet<number>;
  /** Whether nature made it, and no builder. */
  readonly natural: boolean;
  /** Whether the party has seen a cell of it. */
  readonly isKnown: (cell: number) => boolean;
}

/** One of those or of the things asked after, by the cells it is on. */
export interface Spot {
  readonly cells: readonly number[];
  readonly fighter?: Fighter;
  readonly thing?: FloorThing;
  readonly snare?: Snare;
}

/** The nearest of what is asked after: how far off, and which way, unless it is where whoever asks stands. */
export interface Nearest {
  readonly spot: Spot;
  readonly feet: number;
  readonly way?: CompassWay;
}

/** The ground with its shut doors out of the way, by the ground it was made of. */
const DOORLESS = new WeakMap<BattleGround, BattleGround>();

/** The ground as it would be with every shut door on it open, for what goes through so little wood as a door has. */
function doorless({ ground, floor }: Battle): BattleGround {
  if (!floor || floor.doors.size < 1) return ground;
  const made = DOORLESS.get(ground);
  if (made) return made;
  const cells = ground.cells.slice();
  for (const cell of floor.doors) cells[cell] &= ~(GROUND.solid | GROUND.opaque);
  const open = { ...ground, cells };
  DOORLESS.set(ground, open);
  return open;
}

/** Whether nothing thicker than a door is between two footings. */
export function hasLinePastDoors(battle: Battle, from: Footing, to: Footing): boolean {
  return hasLine(doorless(battle), from, to);
}

/** The cells a trap is on: those that set it off, those it comes down on, and the one it comes out of. */
export function cellsOfSnare({ cells, over = [], from }: Snare): number[] {
  return [...new Set([...cells, ...over, ...(from === undefined ? [] : [from])])];
}

/** The traps somebody set to do harm that may still go off and the party knows nothing of. */
export function hiddenTraps({ edition, snares = [] }: Battle): Snare[] {
  return snares.filter((one) => !one.known && !NO_TRAPS.includes(one.kind) && isSet(edition, one));
}

/** Everybody about, those who are no part of a fight that is on with them. */
export function everybody({ fighters, about = [] }: Battle): Fighter[] {
  return [...fighters, ...about];
}

/** Whether somebody is themselves to look at: in no other shape, nor turned to stone. */
function isThemselves({ form, shift, effects }: Fighter): boolean {
  return !form && !shift && !effects.some(({ condition }) => condition === 'petrified');
}

/**
 * Those of what is asked after there are, but those of the party of whoever asks, unless it is one of them by name, and
 * those no such spell finds (see `isUnfound`).
 */
export function spotsOf(battle: Battle, seeker: Fighter, sought: Quarry): Spot[] {
  const isSorted = typeof sought === 'object' ? 'kind' in sought || 'dragon' in sought : sought !== 'foes';
  const bares: readonly Veiled[] = isSorted ? ['place', 'kind'] : ['place'];
  const isOpen = (one: Fighter): boolean => !isUnfound(battle, one, { by: seeker.id, divines: true }, bares);
  const open = everybody(battle).filter((one) => isUp(one) && isOpen(one));
  const others = open.filter((one) => homeOf(one) !== homeOf(seeker));
  const standing = (ones: readonly Fighter[]): Spot[] => ones.map((fighter) => ({ cells: [fighter.at], fighter }));
  const things = (): readonly FloorThing[] => battle.floor?.things() ?? [];
  const asSpots = (ones: readonly FloorThing[]): Spot[] => ones.map((thing) => ({ cells: thing.cells, thing }));
  if (typeof sought === 'object') {
    if ('arm' in sought) return armsAbout(battle, seeker, sought);
    if ('kind' in sought) return standing(others.filter(({ creature }) => creature.id === sought.kind));
    if ('dragon' in sought) return standing(others.filter((one) => isDragonOf(one, sought.dragon)));
    return standing(open.filter((one) => one.id === sought.one && isThemselves(one)));
  }
  switch (sought) {
    case 'foes':
      return standing(others);
    case 'mighty':
      return standing(others.filter(({ creature: { type, cr } }) => MIGHTY.includes(type) && cr >= MIGHTY_CR));
    case 'riches':
      return asSpots(things().filter(({ riches }) => riches));
    case 'traps':
      return [
        ...hiddenTraps(battle).map((snare) => ({ cells: cellsOfSnare(snare), snare })),
        ...asSpots(things().filter(({ needle }) => needle)),
      ];
    case 'keg':
      return (battle.snares ?? [])
        .filter((one) => one.kind === 'keg' && isSet(battle.edition, one))
        .map((snare) => ({ cells: cellsOfSnare(snare), snare }));
    case 'tree':
      return (battle.ground.trees ?? []).map((tree) => ({ cells: footprintOf(battle.ground.grid, tree) }));
    case 'water': {
      const wet = [...(battle.ground.waters ?? [])].filter(([, deep]) => deep > 0).map(([cell]) => cell);
      return wet.length > 0 ? [{ cells: wet }] : [];
    }
    default:
      if ((CREATURE_TYPES as readonly string[]).includes(sought)) {
        return standing(others.filter(({ creature }) => creature.type === sought));
      }
      return asSpots(things().filter(({ kind }) => kind === sought));
  }
}

/** Whether a creature is a dragon of a kind, however old. */
function isDragonOf({ creature: { id, type } }: Fighter, kind: DragonKind): boolean {
  return type === 'dragon' && id.split('-').includes(kind);
}

/**
 * Where the weapons of a kind are: those lying about, and those the creatures of no party of the seeker's have on them;
 * those of one creature alone, whoever's side it is on, where that is asked.
 */
function armsAbout(battle: Battle, seeker: Fighter, { arm, of }: Extract<Quarry, { readonly arm: WeaponId }>): Spot[] {
  const isIt = (name: string): boolean => weaponNamed(battle.edition, name)?.id === arm;
  const lying = (battle.dropped ?? []).filter(({ who, name }) => isIt(name) && (of === undefined || who === of));
  const bearers = everybody(battle).filter(
    (one) =>
      isHere(one) &&
      (of === undefined ? homeOf(one) !== homeOf(seeker) : one.id === of) &&
      weaponsOn(battle, one).some(isIt)
  );
  return [...lying.map(({ at }) => ({ cells: [at] })), ...bearers.map((fighter) => ({ cells: [fighter.at], fighter }))];
}

/** How far a spot is from somebody, in feet, and the cell of it that is nearest. */
export function feetToSpot({ ground: { grid } }: Battle, from: Footing, spot: Spot): { feet: number; cell: number } {
  const span = spot.fighter?.span ?? 1;
  const all = spot.cells.map((cell) => ({ cell, feet: feetBetween(grid, from, { at: cell, span }) }));
  return all.reduce((best, one) => (one.feet < best.feet ? one : best), {
    cell: spot.cells[0] ?? from.at,
    feet: Infinity,
  });
}

/** How many cells of water running on its way there keeps a spell from finding what is beyond: ten feet of it. */
const WATER_BARS = 2;

/** Whether water that runs, ten feet of it or more, is on the straight way from somebody to a cell. */
function isBeyondWater(battle: Battle, from: Fighter, cell: number): boolean {
  const { running } = battle.ground;
  if (!running?.size) return false;
  let wide = 0;
  return cellsToward(battle, from, cell).some((at) => (wide = running.has(at) ? wide + 1 : 0) >= WATER_BARS);
}

/**
 * The nearest of what is asked after within so many feet of whoever asks, or nothing where there is none; none of it
 * beyond running water, where that `bars` the asking.
 */
export function nearestOf(
  battle: Battle,
  seeker: Fighter,
  sought: Quarry,
  within = Infinity,
  bars?: 'runningWater'
): Nearest | undefined {
  const found = spotsOf(battle, seeker, sought)
    .map((spot) => ({ spot, ...feetToSpot(battle, seeker, spot) }))
    .filter(({ feet, cell }) => feet <= within && !(bars && isBeyondWater(battle, seeker, cell)))
    .sort((a, b) => a.feet - b.feet)[0];
  if (!found) return undefined;
  const heading = headingTo(battle, seeker, found.cell);
  return {
    spot: found.spot,
    feet: found.feet,
    ...(heading === undefined || found.feet === 0 ? {} : { way: compassOf(heading) }),
  };
}
