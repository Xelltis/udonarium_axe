import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { calledCells, mayCallTo, mayCallToAll, mostPlaced } from '@axe/domain/rules5e/calling-places';
import { foundBy, type Taken, takenAtPlaces } from '@axe/domain/rules5e/hand';
import { areOver, placeFits, placeOver, placesFit, strayPlaces } from '@axe/domain/rules5e/places';
import { mayRelight, relightSpots, relitAt } from '@axe/domain/rules5e/relighting';
import type { PlacesAsked } from '@axe/domain/rules5e/rules-data';
import { castingFrom } from '@axe/domain/rules5e/shared-senses';

/** What a spell puts at each of its places: a light, its area, by the shape of that, or one of those it calls up. */
export type PlacedWhat = 'light' | 'cube' | 'sphere' | 'creature';

/**
 * The places a hand has put a spell at so far, for one that comes in several (see `Spell.places`) or calls several up,
 * those it puts nowhere coming about the ones it does.
 */
export interface PlacesPut {
  readonly what: PlacedWhat;
  readonly asked: PlacesAsked;
  /** The cells taken in at any of them, and whom. */
  readonly taken: Taken;
  /** The cells of those that lie too far from all the others to be put there with them. */
  readonly stray: readonly number[];
  /** How many more there have to be at the least. */
  readonly missing: number;
  /** Whether it may be cast at them as they are. */
  readonly isFit: boolean;
}

/** How one spell is put at its several places, whatever of it is put at each. */
interface Placing {
  readonly what: PlacedWhat;
  readonly asked: PlacesAsked;
  /** Whether it may be put at a cell, wherever the others are. */
  readonly fits: (at: number) => boolean;
  /** Whether it may be cast at some cells at once. */
  readonly isFit: (points: readonly number[]) => boolean;
  /** Those of some cells that lie too far from all the others. */
  readonly stray: (points: readonly number[]) => number[];
  /** The place of some that takes a cell in, or nothing where none does. */
  readonly under: (points: readonly number[], cell: number) => number | undefined;
  /** Whether two places take up some of the same ground. */
  readonly areOver: (at: number, other: number) => boolean;
  readonly taken: (points: readonly number[]) => Taken;
}

/** Every cell a fighter may have a place at of the spell a key names; none where that comes in no several. */
export function placeSpotsBy(battle: Battle, fighter: Fighter, key: string): number[] {
  return withPlaces(battle, fighter, key, ({ fits }) => [...battle.ground.cells.keys()].filter(fits)) ?? [];
}

/** What the spell a key names comes to put at some places, or nothing where that comes in no several. */
export function placesPutBy(
  battle: Battle,
  fighter: Fighter,
  key: string,
  points: readonly number[]
): PlacesPut | null {
  return withPlaces(battle, fighter, key, ({ what, asked, taken, stray, isFit }) => ({
    what,
    asked,
    taken: taken(points),
    stray: stray(points),
    missing: Math.max(0, (asked.least ?? 1) - points.length),
    isFit: isFit(points),
  }));
}

/** The place of some a spell is put at that a cell lies in, or null where it lies in none of them. */
export function placeUnder(
  battle: Battle,
  fighter: Fighter,
  key: string,
  points: readonly number[],
  cell: number
): number | null {
  return withPlaces(battle, fighter, key, ({ under }) => under(points, cell)) ?? null;
}

/** Whether the spell a key names may be put at a cell with some places of it, taking up none of their ground there. */
export function isClearOf(
  battle: Battle,
  fighter: Fighter,
  key: string,
  points: readonly number[],
  cell: number
): boolean {
  return withPlaces(battle, fighter, key, ({ areOver }) => points.every((at) => !areOver(at, cell))) === true;
}

/** Looks at how the spell a key names that comes in several places is put at them, from where it is cast. */
function withPlaces<T>(battle: Battle, fighter: Fighter, key: string, look: (placing: Placing) => T): T | null {
  const use = foundBy(battle, fighter, key)?.use;
  const cast = use?.cast;
  if (!use || !cast) return null;
  return castingFrom(battle, fighter, use, () => {
    const { places } = cast.spell;
    if (use.standing && places) return look(movedToAll(battle, fighter, key, use.standing, places));
    const placing = places ? putAtAll(battle, fighter, key, cast, places) : calledToAll(battle, fighter, cast);
    return placing && look(placing);
  });
}

/** How a spell that comes in several places is put at them (see `Spell.places`). */
function putAtAll(battle: Battle, fighter: Fighter, key: string, cast: SpellCast, asked: PlacesAsked): Placing {
  const { spell, level } = cast;
  const { grid } = battle.ground;
  return {
    what: spell.kind === 'light' ? 'light' : spell.area?.shape === 'cube' ? 'cube' : 'sphere',
    asked,
    fits: (at) => placeFits(battle, fighter, spell, level, at),
    isFit: (points) => placesFit(battle, fighter, spell, level, points),
    stray: (points) => strayPlaces(grid, spell, level, points),
    under: (points, cell) => placeOver(grid, spell, level, points, cell),
    areOver: (at, other) => areOver(grid, spell, level, at, other),
    taken: (points) => takenAtPlaces(battle, fighter, key, points) ?? { cells: [], caught: [] },
  };
}

/** How the lights a spell put up are moved each by itself (see `relitAt`): those they are moved to, the rest as they are. */
function movedToAll(
  battle: Battle,
  fighter: Fighter,
  key: string,
  standing: StandingSpell,
  asked: PlacesAsked
): Placing {
  const spots = new Set(relightSpots(battle, standing));
  return {
    what: 'light',
    asked: { ...asked, most: standing.points?.length ?? 0, least: 1 },
    fits: (at) => spots.has(at),
    isFit: (points) => mayRelight(battle, standing, points),
    stray: (points) => relitAt(battle, standing, points)?.stray ?? [],
    under: (points, cell) => points.find((at) => at === cell),
    areOver: (at, other) => at === other,
    taken: (points) =>
      takenAtPlaces(battle, fighter, key, relitAt(battle, standing, points)?.points ?? points) ?? {
        cells: [],
        caught: [],
      },
  };
}

/** How those a spell calls up are put where they come, or nothing for one that calls no several its caster places. */
function calledToAll(battle: Battle, fighter: Fighter, cast: SpellCast): Placing | null {
  const most = mostPlaced(battle, fighter, cast);
  if (most < 2) return null;
  const cellsAt = (at: number): number[] => calledCells(battle, fighter, cast, at);
  return {
    what: 'creature',
    asked: { most },
    fits: mayCallTo(battle, fighter, cast),
    isFit: (points) => mayCallToAll(battle, fighter, cast, points),
    stray: () => [],
    under: (points, cell) => points.find((at) => cellsAt(at).includes(cell)),
    areOver: (at, other) => cellsAt(at).some((cell) => cellsAt(other).includes(cell)),
    taken: (points) => ({ cells: points.flatMap(cellsAt), caught: [], comes: true }),
  };
}
