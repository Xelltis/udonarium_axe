/**
 * The looks a wall drawn out of a kit of parts may wear in place of its plain one, where its kit has
 * the part: an arch left open over a sill, one closed by an iron grate, one fallen in, a pier standing
 * alone, one that broke off and fell, and a wide arch carried over open floor from one pier to the next,
 * walked under. Panels are a wall between two rooms of a house with mats, that would slide aside, and a port is what a
 * gun is run out of in the side of a ship. A secret one is worn by a door, which is drawn as the wall it stands in until it is opened.
 */
export const WALL_LOOKS = ['window', 'grate', 'ruin', 'pier', 'stump', 'arch', 'secret', 'panel', 'port'] as const;

export type WallLook = (typeof WALL_LOOKS)[number];

/** What may fill a gap left in a wall: a door hung in it, or a wide arch carried over it. */
export type WallGap = 'door' | Extract<WallLook, 'arch'>;

/** The looks that stand in the way as any wall does, but are seen and shot through. */
export const WALL_LOOKS_SEEN_THROUGH: readonly WallLook[] = ['window', 'grate', 'ruin', 'stump', 'arch', 'port'];

/**
 * The walls drawn otherwise on the side that looks out of doors than on the one that looks into a room, by the names of
 * their models. What they wear is kept to its own cell, a window in the middle of it, rather than shared with the next.
 */
export const SIDED_WALLS: ReadonlySet<string> = new Set([
  'ship_wall',
  'ship_rail_wall',
  'mud_wall',
  'izba_wall',
  'amakan_wall',
]);

/** The walls that run straight wherever they go, by the names of their models: on hexes too, where they turn square corners, and aslant over squares (see `wallLinesOf`). */
export const STRAIGHT_WALLS: ReadonlySet<string> = SIDED_WALLS;

/** The walls that run on into those of another model as one: the bulwark round the deck of a ship into the side of its cabins. */
export const WALLS_ALIKE: Readonly<Record<string, string>> = { ship_rail_wall: 'ship_wall' };

/**
 * The low walls that reach right to the middle of a wall of another model beside them, for no gap to be left where the
 * two meet, by the names of their models: a bulwark to the side of a cabin, and a balustrade to either.
 */
export const LEANING_WALLS: Readonly<Record<string, readonly string[]>> = {
  ship_rail_wall: ['ship_wall'],
  ship_baluster_wall: ['ship_rail_wall', 'ship_wall'],
};

/** The least height of a door hung in a wall, in cells: what opens and shuts lower than that is a lid let into a floor. */
const LEAST_DOOR = 0.5;

/** Whether what opens and shuts is a door in a wall, by how tall it stands in cells, for the walls beside it to run up to. */
export function hangsInWall(height: number): boolean {
  return height >= LEAST_DOOR;
}

/** How high a pier that broke off still stands, of the height of the walls. */
export const STUMP_HEIGHT_SHARE = 0.5;

/** Whether a look is of stone standing alone in the middle of its cell, reaching out to no wall and reached by none. */
export function standsAlone(look: WallLook | '' | null | undefined): boolean {
  return look === 'pier' || look === 'stump';
}

/** The look a block is written down to wear, or empty for the plain wall, as for one this version does not know. */
export function wallLookOf(written: unknown): WallLook | '' {
  return (WALL_LOOKS as readonly unknown[]).includes(written) ? (written as WallLook) : '';
}
