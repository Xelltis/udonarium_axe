/**
 * The looks a wall drawn out of a kit of parts may wear in place of its plain one, where its kit has the part: an arch
 * left open over a sill, one closed by an iron grate, one fallen in, a pier standing alone, one that broke off and
 * fell, and a wide arch carried over open floor from one pier to the next, walked under. Panels are a wall between two
 * rooms of a house with mats, that would slide aside, and a port is what a gun is run out of in the side of a ship. A
 * stall is the front of a shop open over a counter to the street, and one shut has its shutters up. A secret one is
 * worn by a door, which is drawn as the wall it stands in until it is opened.
 */
export const WALL_LOOKS = [
  ...(['window', 'grate', 'ruin', 'pier', 'stump', 'arch', 'secret', 'panel', 'port'] as const),
  ...(['stall', 'shut'] as const),
] as const;

export type WallLook = (typeof WALL_LOOKS)[number];

/** What may fill a gap left in a wall: a door hung in it, or a wide arch carried over it. */
export type WallGap = 'door' | Extract<WallLook, 'arch'>;

/** The looks that stand in the way as any wall does, but are seen and shot through. */
export const WALL_LOOKS_SEEN_THROUGH: readonly WallLook[] = [
  'window',
  'grate',
  'ruin',
  'stump',
  'arch',
  'port',
  'stall',
];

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
  'shop_wall',
  'conv_wall',
  'tower_wall',
  'tower_parapet',
  'arcade_wall',
  'cafe_wall',
  'mansion_wall',
  'mansion_ruin_wall',
  'hospital_wall',
  'temple_wall',
  'temple_ruin_wall',
]);

/**
 * What the front of a shop under an arch wears from cell to cell, all of it under the one: open over its counter, or
 * its shutters up.
 */
const FRONT_LOOKS: readonly (WallLook | '')[] = ['stall', 'shut'];

/** Whether a wall that wears a look is of the front of a shop under an arch. */
export function isFrontLook(look: WallLook | '' | null | undefined): boolean {
  return FRONT_LOOKS.includes(look ?? '');
}

/**
 * The doors made to stand in the front of a shop, by the names of their models: what the wall beside each wears there,
 * that goes on over it, and whether it stands under the end of an arch, its pier at the end away from the rest.
 */
const FRONT_DOORS: Readonly<
  Record<string, { readonly looks: readonly (WallLook | '')[]; readonly isPiered: boolean }>
> = {
  door_shop: { looks: FRONT_LOOKS, isPiered: true },
  door_auto: { looks: ['window'], isPiered: false },
  door_arcade: { looks: FRONT_LOOKS, isPiered: false },
};

/** Whether a door of a model is made for the front of a shop that wears a look beside it. */
export function isFrontDoorOf(model: string, look: WallLook | '' | null | undefined): boolean {
  return !!look && FRONT_DOORS[model]?.looks.includes(look) === true;
}

/**
 * Whether a door of a model stands under the end of an arch, and is hung for the pier of that to be away from the rest
 * of the front.
 */
export function isPieredDoor(model: string): boolean {
  return FRONT_DOORS[model]?.isPiered === true;
}

/**
 * The doors drawn otherwise on the side that looks out of doors than on the one that looks into a room, by the names of
 * their models.
 */
const FACED_DOORS: ReadonlySet<string> = new Set(['door_arcade', 'door_cafe', 'door_mansion', 'door_mansion_ruin']);

/** Whether a door of a model has an outer side, to be hung with that out of doors. */
export function isFacedDoor(model: string): boolean {
  return FACED_DOORS.has(model);
}

/**
 * Whether what one cell of a wall wears goes on over the next, that wearing the same, or both of them being of the
 * front of one shop.
 */
export function goesOnOver(look: WallLook | '' | null | undefined, next: WallLook | '' | null | undefined): boolean {
  return !!look && (look === next || (isFrontLook(look) && isFrontLook(next)));
}

/**
 * The walls that run straight wherever they go, by the names of their models: on hexes too, where they turn square
 * corners, and aslant over squares (see `wallLinesOf`).
 */
export const STRAIGHT_WALLS: ReadonlySet<string> = SIDED_WALLS;

/**
 * The walls that run on into those of another model as one: the bulwark round the deck of a ship into the side of its
 * cabins, and the parapet round the roof of a tower into the head of its stair.
 */
export const WALLS_ALIKE: Readonly<Record<string, string>> = {
  ship_rail_wall: 'ship_wall',
  tower_parapet: 'tower_wall',
};

/**
 * The low walls that reach right to the middle of a wall of another model beside them, for no gap to be left where the
 * two meet, by the names of their models: a bulwark to the side of a cabin, and a balustrade to either.
 */
export const LEANING_WALLS: Readonly<Record<string, readonly string[]>> = {
  ship_rail_wall: ['ship_wall'],
  ship_baluster_wall: ['ship_rail_wall', 'ship_wall'],
  tower_parapet: ['tower_wall'],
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
