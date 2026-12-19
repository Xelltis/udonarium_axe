/** How many cells round the eye the minimap reaches on a table that says nothing else. */
export const MINIMAP_RADIUS_CELLS = 5;
/** The furthest a table may let the minimap reach. */
export const MAX_MINIMAP_RADIUS_CELLS = 20;

/** How a table asks the first-person minimap to be drawn, the same for everyone in the room. */
export interface MinimapLook {
  /** Cells round the eye the minimap reaches; 0 puts the minimap away. */
  radiusCells: number;
  /** Whether doors, shut or open, are drawn as wall, so the map does not give away where they are. */
  doorsAsWalls: boolean;
  /** Whether ground nobody may enter is drawn as floor, so the map does not give it away. */
  noEntryAsFloor: boolean;
}

export const DEFAULT_MINIMAP_LOOK: Readonly<MinimapLook> = Object.freeze({
  radiusCells: MINIMAP_RADIUS_CELLS,
  doorsAsWalls: false,
  noEntryAsFloor: false,
});

/** The table fields {@link minimapLookOf} reads, as they come out of a save of any age. */
export interface MinimapLookSource {
  minimapRadius: unknown;
  minimapDoorsAsWalls: unknown;
  minimapNoEntryAsFloor: unknown;
}

/**
 * How far a table lets the minimap reach: a whole number of cells from 0 to
 * {@link MAX_MINIMAP_RADIUS_CELLS}, and the default wherever the field holds no number at all - an
 * empty field included, which is a table that never said, not one that put the minimap away.
 */
export function readMinimapRadius(value: unknown): number {
  if (typeof value === 'string' && value.trim().length < 1) return MINIMAP_RADIUS_CELLS;
  if (typeof value !== 'number' && typeof value !== 'string') return MINIMAP_RADIUS_CELLS;
  const cells = Number(value);
  if (!Number.isFinite(cells)) return MINIMAP_RADIUS_CELLS;
  return Math.min(MAX_MINIMAP_RADIUS_CELLS, Math.max(0, Math.round(cells)));
}

/** How the given table asks the minimap to be drawn; the default where there is no table. */
export function minimapLookOf(table: MinimapLookSource | null | undefined): MinimapLook {
  if (!table) return { ...DEFAULT_MINIMAP_LOOK };
  return {
    radiusCells: readMinimapRadius(table.minimapRadius),
    doorsAsWalls: table.minimapDoorsAsWalls === true,
    noEntryAsFloor: table.minimapNoEntryAsFloor === true,
  };
}

/** Whether two looks draw the same minimap. */
export function sameMinimapLook(a: MinimapLook, b: MinimapLook): boolean {
  return a.radiusCells === b.radiusCells && a.doorsAsWalls === b.doorsAsWalls && a.noEntryAsFloor === b.noEntryAsFloor;
}
