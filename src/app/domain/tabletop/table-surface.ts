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
