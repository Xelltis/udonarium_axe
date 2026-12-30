import type { CellPoint } from '@axe/domain/tabletop/fog/cell-grid';

/** How far behind the middle of a thing the wall it hangs on is looked for, in cells: into the next cell, and no further. */
const LOOKED_FOR_WITHIN = 0.6;
/** How finely the way back is gone along, in cells, and how many times the place it runs into a wall is halved in on. */
const STEP = 0.05;
const HALVINGS = 8;

/**
 * A wall a point of the floor lies in: drawn to the edge of its cell, or, for one drawn out of a kit,
 * about a line through the middle of the cell, only so thick to either side of it.
 */
export interface WallThere {
  /** The middle of the cell the point lies in. */
  readonly middle: CellPoint;
  /** How far its face stands off that middle, in table pixels, or null for one drawn to the edge of its cell. */
  readonly halfPx: number | null;
}

/**
 * How far behind a thing the face of the wall it has its back to is drawn, in table pixels from the
 * thing's middle, or null where no wall stands right behind it, or it stands in one itself. The way it
 * faces is told in degrees clockwise from east, as a light's direction is.
 */
export function wallBehindPx(
  middle: CellPoint,
  facingDeg: number,
  cellPx: number,
  wallAt: (point: CellPoint) => WallThere | null
): number | null {
  const turn = (facingDeg * Math.PI) / 180;
  const [aheadX, aheadY] = [Math.cos(turn), Math.sin(turn)];
  const back = (px: number): CellPoint => ({ x: middle.x - aheadX * px, y: middle.y - aheadY * px });
  if (!(cellPx > 0) || wallAt(middle)) return null;
  for (let far = STEP; far <= LOOKED_FOR_WITHIN + STEP / 2; far += STEP) {
    const wall = wallAt(back(far * cellPx));
    if (!wall) continue;
    // Run into just at its edge, a wall is asked which cell it is in from a step further, as an edge is the next cell's too.
    const within = wallAt(back((far + STEP) * cellPx)) ?? wall;
    if (within.halfPx !== null) {
      return (middle.x - within.middle.x) * aheadX + (middle.y - within.middle.y) * aheadY - within.halfPx;
    }
    let [open, shut] = [(far - STEP) * cellPx, far * cellPx];
    for (let half = 0; half < HALVINGS; half++) {
      const between = (open + shut) / 2;
      if (wallAt(back(between))) shut = between;
      else open = between;
    }
    return shut;
  }
  return null;
}
