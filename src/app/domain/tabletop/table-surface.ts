/**
 * The faces of a table a thing may stand on, as their names are read: kept apart from the thing itself so
 * that what reads a copy of the table, as the video of a recording does, reads a face as the table does.
 */

/** Where a thing on a table is: the place it is in, the corner it is placed by, and the face it stands on. */
export interface TabletopLocation {
  name: string;
  x: number;
  y: number;
  /** One of the table's own faces, or the identifier of a board standing on it. */
  surface?: string;
  /**
   * The bench a piece waits on (`castPlaceOf`), by the identifier of its board, for one standing on the
   * floor on the ground the bench marks out; absent for anything else. Kept with the place so that a
   * piece leaves the bench in the same write that moves it off.
   */
  bench?: string;
}

export type TableSurface = 'floor' | 'north-wall' | 'east-wall' | 'south-wall' | 'west-wall';

export const TABLE_SURFACES: readonly TableSurface[] = [
  'floor',
  'north-wall',
  'east-wall',
  'south-wall',
  'west-wall',
] as const;

/** The words a face is called by that are not the name of a face: nothing, said aloud. */
const NOT_A_SURFACE: ReadonlySet<string> = new Set(['', 'null', 'undefined']);

/**
 * The name an object gives for the face it stands on, or nothing where it gives none.
 *
 * A face left behind travels between seats as nothing and can come back written out as the
 * word for it. Read as a name it is the name of a face nobody has, which is a piece standing
 * somewhere that is not on the table at all.
 */
function namedSurface(object: { location: { surface?: string } }): string {
  const surface = object.location.surface ?? '';
  return NOT_A_SURFACE.has(surface) ? '' : surface;
}

/** The face an object stands on by name, with the floor named where it names none. */
export function surfaceKeyOf(object: { location: { surface?: string } }): string {
  const surface = namedSurface(object);
  return surface.length > 0 ? surface : 'floor';
}

/** Whether an object stands on something other than the floor: one of the walls, or a board. */
export function isOffTheFloor(object: { location: { surface?: string } }): boolean {
  return surfaceKeyOf(object) !== 'floor';
}

/**
 * The table face an object stands on, with a board, an unknown name or no name at all read as the
 * floor.
 */
export function surfaceOf(object: { location: { surface?: string } }): TableSurface {
  const surface = namedSurface(object) as TableSurface;
  return TABLE_SURFACES.includes(surface) ? surface : 'floor';
}

/** The bench a thing waits on, by the identifier of its board, or nothing for one that waits on none. */
export function benchIdOf(object: { location: { bench?: string } }): string {
  const bench = object.location.bench ?? '';
  return NOT_A_SURFACE.has(bench) ? '' : bench;
}

/**
 * A place with the bench a piece waits on written into it, or with none where `bench` is empty, the piece
 * standing on the floor.
 */
export function locationOnBench(
  location: { readonly name: string; readonly x: number; readonly y: number },
  bench: string
): TabletopLocation {
  const { name, x, y } = location;
  return bench === '' ? { name, x, y } : { name, x, y, bench };
}

/**
 * Whether a thing stands on the floor to be played with: not on a wall, nor waiting on a bench beside the
 * table, which is ground no move, light, eye or fight on the table reaches. One on a board is read as
 * standing on the floor, as {@link surfaceOf} reads it.
 */
export function standsInPlay(object: { location: { surface?: string; bench?: string } }): boolean {
  return surfaceOf(object) === 'floor' && benchIdOf(object) === '';
}

/**
 * The board an object is standing on, or nothing when it is on the table itself.
 *
 * A board names its face by its own identifier, so anything that is not one of the five
 * faces the table has is the name of a board.
 */
export function boardSurfaceOf(object: { location: { surface?: string } }): string {
  const surface = namedSurface(object);
  return TABLE_SURFACES.includes(surface as TableSurface) ? '' : surface;
}
