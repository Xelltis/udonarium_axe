import type { BattlefieldClimateId } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import type { BattlefieldTownStyleId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { clampFieldRelief, clampFieldSize, DEFAULT_FIELD_RELIEF } from '@axe/domain/tabletop/field/field-atmosphere';
import type { FieldSeason } from '@axe/domain/tabletop/field/field-models';
import { GridType } from '@axe/domain/tabletop/grid-type';

/** How much of a kind of country a battlefield is given, from none of it to a great deal. */
export const BATTLEFIELD_AMOUNTS = ['none', 'few', 'normal', 'many'] as const;

export type BattlefieldAmount = (typeof BATTLEFIELD_AMOUNTS)[number];

/** What a battlefield is made up of: the land it lies in, how many towns and forts, and how much of each kind of country. */
export interface BattlefieldMakeup {
  readonly climate: BattlefieldClimateId;
  readonly towns: 0 | 1 | 2;
  readonly forts: 0 | 1;
  readonly forest: BattlefieldAmount;
  readonly mountain: BattlefieldAmount;
  readonly river: BattlefieldAmount;
  readonly coast: BattlefieldAmount;
  readonly lake: BattlefieldAmount;
  /** Whether its town stands on the shore, with piers out into the sea. Nothing without a coast and a town. */
  readonly harbour: boolean;
}

/** The boards a master may ask for by name, in the order they are offered, those of a land together. */
export const BATTLEFIELD_COMPOSITION_IDS = [
  'town',
  'coast',
  'river',
  'fort',
  'port',
  'lake',
  'plain',
  'forest',
  'valley',
  'twinTowns',
  'lakeTown',
  'townAndFort',
  'riverFort',
  'coastFort',
  'snowPlain',
  'snowTown',
  'snowFort',
  'frozenLake',
  'desert',
  'oasis',
  'canyon',
  'desertFort',
  'marsh',
  'marshVillage',
  'marshWood',
  'marshFort',
  'volcano',
  'volcanoTown',
  'lavaFort',
  'burntWood',
] as const;

export type BattlefieldCompositionId = (typeof BATTLEFIELD_COMPOSITION_IDS)[number];

/** A board of green country with nothing on it but plain, which every named one is told apart from. */
const BARE: BattlefieldMakeup = {
  climate: 'green',
  towns: 0,
  forts: 0,
  forest: 'none',
  mountain: 'none',
  river: 'none',
  coast: 'none',
  lake: 'none',
  harbour: false,
};
const SNOW: BattlefieldMakeup = { ...BARE, climate: 'snow' };
const DESERT: BattlefieldMakeup = { ...BARE, climate: 'desert' };
const MARSH: BattlefieldMakeup = { ...BARE, climate: 'marsh' };
const VOLCANO: BattlefieldMakeup = { ...BARE, climate: 'volcano' };

/** What each named board is made up of. A town with nothing else beside it fills the whole board. */
export const BATTLEFIELD_COMPOSITIONS: Readonly<Record<BattlefieldCompositionId, BattlefieldMakeup>> = {
  town: { ...BARE, towns: 1 },
  coast: { ...BARE, towns: 1, forest: 'normal', coast: 'normal' },
  river: { ...BARE, towns: 1, forest: 'few', river: 'normal' },
  fort: { ...BARE, forts: 1, forest: 'few', mountain: 'many' },
  port: { ...BARE, towns: 1, forest: 'few', coast: 'many', harbour: true },
  lake: { ...BARE, forest: 'many', lake: 'normal' },
  plain: { ...BARE, forest: 'few' },
  forest: { ...BARE, forest: 'many', river: 'few' },
  valley: { ...BARE, forest: 'normal', mountain: 'many', river: 'normal' },
  twinTowns: { ...BARE, towns: 2, forest: 'few', river: 'normal' },
  lakeTown: { ...BARE, towns: 1, forest: 'normal', lake: 'normal' },
  townAndFort: { ...BARE, towns: 1, forts: 1, forest: 'normal', mountain: 'few' },
  riverFort: { ...BARE, forts: 1, forest: 'normal', river: 'normal' },
  coastFort: { ...BARE, forts: 1, forest: 'few', mountain: 'few', coast: 'normal' },
  snowPlain: { ...SNOW, forest: 'normal', lake: 'few' },
  snowTown: { ...SNOW, towns: 1, forest: 'normal', river: 'normal' },
  snowFort: { ...SNOW, forts: 1, forest: 'few', mountain: 'many' },
  frozenLake: { ...SNOW, forest: 'normal', mountain: 'few', lake: 'many' },
  desert: { ...DESERT, forest: 'few', mountain: 'few' },
  oasis: { ...DESERT, towns: 1, forest: 'normal', lake: 'normal' },
  canyon: { ...DESERT, forest: 'few', mountain: 'many', river: 'normal' },
  desertFort: { ...DESERT, forts: 1, forest: 'few', mountain: 'normal' },
  marsh: { ...MARSH, forest: 'normal', river: 'normal', lake: 'many' },
  marshVillage: { ...MARSH, towns: 1, forest: 'normal', lake: 'normal' },
  marshWood: { ...MARSH, forest: 'many', river: 'normal' },
  marshFort: { ...MARSH, forts: 1, forest: 'normal', lake: 'normal' },
  volcano: { ...VOLCANO, forest: 'few', mountain: 'many', river: 'normal' },
  volcanoTown: { ...VOLCANO, towns: 1, forest: 'few', mountain: 'normal', river: 'few' },
  lavaFort: { ...VOLCANO, forts: 1, mountain: 'normal', lake: 'normal' },
  burntWood: { ...VOLCANO, forest: 'many', lake: 'few' },
};

/** The boards offered by name that lie in a land. */
export function battlefieldCompositionsIn(climate: BattlefieldClimateId): readonly BattlefieldCompositionId[] {
  return BATTLEFIELD_COMPOSITION_IDS.filter((id) => BATTLEFIELD_COMPOSITIONS[id].climate === climate);
}

/** Whether a harbour has anywhere to be: a town to stand in and a sea to look out on. */
export function mayHaveHarbour(makeup: BattlefieldMakeup): boolean {
  return makeup.towns > 0 && makeup.coast !== 'none';
}

/** A makeup as the board is laid from it, a harbour with nowhere to be left out. */
function settledMakeup(makeup: BattlefieldMakeup): BattlefieldMakeup {
  return { ...makeup, harbour: makeup.harbour && mayHaveHarbour(makeup) };
}

/** The named board of a makeup, or null for one that is none of them, which a master made up alone. */
export function battlefieldCompositionOf(makeup: BattlefieldMakeup): BattlefieldCompositionId | null {
  const keys = Object.keys(BARE) as (keyof BattlefieldMakeup)[];
  const laid = settledMakeup(makeup);
  return (
    BATTLEFIELD_COMPOSITION_IDS.find((id) => keys.every((key) => BATTLEFIELD_COMPOSITIONS[id][key] === laid[key])) ??
    null
  );
}

/** What a battlefield is asked for as. */
export interface BattlefieldRequest {
  readonly makeup: BattlefieldMakeup;
  /** What the towns are built as. Left out, of tiled houses. */
  readonly townStyle?: BattlefieldTownStyleId;
  /**
   * The season green country lies in; no other land has any. Left out, none in particular, which grows its
   * woods as in summer.
   */
  readonly season?: FieldSeason;
  /** How many cells across. The board is laid out three deep for every four across. */
  readonly size: number;
  /** What shape the cells are. Left out, squares. */
  readonly gridType?: GridType;
  /** How high a mountain stands over the plain, in cells; a hill half of it. Left out, two. */
  readonly relief?: number;
  readonly seed: number;
}

/** A request with everything it left out filled in and every number held to what a board may be. */
export type SettledBattlefieldRequest = Required<BattlefieldRequest>;

/**
 * Fills in what a request left out, and holds its numbers to the limits the field generator holds its
 * own to. What there is no place for is put aside: a harbour without a town by the sea, and the style
 * of towns there are none of, which would otherwise pave the roads of a board without them, and the season
 * of a land that is the same the year round.
 */
export function settleBattlefieldRequest(request: BattlefieldRequest): SettledBattlefieldRequest {
  const makeup = settledMakeup(request.makeup);
  return {
    makeup,
    townStyle: makeup.towns > 0 ? (request.townStyle ?? 'tiled') : 'tiled',
    season: makeup.climate === 'green' ? (request.season ?? '') : '',
    size: clampFieldSize(request.size),
    gridType: request.gridType ?? GridType.SQUARE,
    relief: clampFieldRelief(request.relief ?? DEFAULT_FIELD_RELIEF),
    seed: request.seed,
  };
}

/** Whether the towns asked for have the whole board to themselves, no other country being asked for. */
export function isAllTown(makeup: BattlefieldMakeup): boolean {
  return (
    makeup.towns > 0 &&
    makeup.forts === 0 &&
    [makeup.forest, makeup.mountain, makeup.river, makeup.coast, makeup.lake].every((amount) => amount === 'none')
  );
}
