/*
 * The floors of the storeys of what is built on a table, as plain boxes: what is under one, over one, or cut off by one.
 * Kept apart from the reading of them off the blocks, for whatever works on a copy of a table to ask the same.
 */

/** What of a table something lies over, in table pixels. */
export interface FloorBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** A piece of the floor of a storey: how high over the board it is walked and it hangs, in table pixels. */
export interface FloorPiece extends FloorBox {
  readonly storey: number;
  readonly topPx: number;
  readonly footPx: number;
}

/** The floors of the storeys of what is built on a table. */
export interface StoreyFloors {
  /** How many storeys there are, the ground among them. */
  readonly count: number;
  readonly pieces: readonly FloorPiece[];
  /** What each storey is built over, and how high its floor is, by its number. */
  readonly storeys: ReadonlyMap<number, FloorBox & { readonly topPx: number }>;
}

/** The floors of storeys by the pieces of them alone, for a table whose storeys all have a floor. */
export function storeyFloorsAmong(pieces: readonly FloorPiece[]): StoreyFloors {
  const storeys = new Map<number, FloorBox & { topPx: number }>();
  for (const { storey, minX, minY, maxX, maxY, topPx } of pieces) {
    const held = storeys.get(storey);
    storeys.set(storey, {
      minX: Math.min(held?.minX ?? minX, minX),
      minY: Math.min(held?.minY ?? minY, minY),
      maxX: Math.max(held?.maxX ?? maxX, maxX),
      maxY: Math.max(held?.maxY ?? maxY, maxY),
      topPx: Math.min(held?.topPx ?? topPx, topPx),
    });
  }
  return { count: Math.max(1, ...storeys.keys()), pieces, storeys };
}

/** A point over the board, in table pixels. */
export interface FloorPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const isIn = ({ minX, minY, maxX, maxY }: FloorBox, x: number, y: number) =>
  x >= minX && x <= maxX && y >= minY && y <= maxY;

/**
 * Which storey whatever stands at a point is on, by how high over the board it stands: the highest it is over the floor
 * of, or no more than so far under, within what that storey is built over; else the ground.
 */
export function storeyStoodOn({ storeys }: StoreyFloors, { x, y, z }: FloorPoint, within: number): number {
  let on = 1;
  for (const [storey, box] of storeys) {
    if (storey > on && isIn(box, x, y) && z >= box.topPx - within) on = storey;
  }
  return on;
}

/** Whether the floor of a storey lies between two points. */
export function isFloorBetween({ pieces }: StoreyFloors, a: FloorPoint, b: FloorPoint): boolean {
  if (a.z === b.z) return false;
  return pieces.some((piece) => {
    const level = (piece.topPx + piece.footPx) / 2;
    if (a.z > level === b.z > level) return false;
    const share = (level - a.z) / (b.z - a.z);
    return isIn(piece, a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share);
  });
}

/** What is seen at a point by whoever looks down on a table shown up to a storey: the floor of that or of the highest under it there, else the ground. */
export function floorSeenAt(
  { pieces }: StoreyFloors,
  x: number,
  y: number,
  upTo: number
): { readonly storey: number; readonly topPx: number } {
  let seen = { storey: 1, topPx: 0 };
  for (const { storey, topPx, ...box } of pieces) {
    if (storey <= upTo && storey > seen.storey && isIn(box, x, y)) seen = { storey, topPx };
  }
  return seen;
}

/** Whether no floor, shown or not, lies between a point and what is seen under it or over it by whoever looks down on a table shown up to a storey. */
export function isOverFloorSeen(floors: StoreyFloors, point: FloorPoint, upTo: number): boolean {
  const { topPx } = floorSeenAt(floors, point.x, point.y, upTo);
  return !isFloorBetween(floors, point, { ...point, z: topPx });
}
