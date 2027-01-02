import { clamp } from '@axe/core/util/clamp';
import { cellCenterOf, cellCount, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, groundLiftOfBlock, GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { isSquareGrid } from '@axe/domain/tabletop/move/move-grid';
import { terrainPassageOf } from '@axe/domain/tabletop/move/terrain-passage';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { forEachCellUnder, terrainCovers } from '@axe/domain/tabletop/terrain-box';
import { SurfaceLean, terrainLeanAt, terrainTopPxAt } from '@axe/domain/tabletop/terrain-slope-surface';
import { treadThickPx, windsUp } from '@axe/domain/tabletop/winding-stair';

/**
 * Whether a block is something a piece walked at ends up standing on top of: never one that lets
 * everybody through, which is walked through at the height of the floor.
 */
export function canBeStoodOn(terrain: Terrain): boolean {
  if (surfaceOf(terrain) !== 'floor') return false;
  if (terrain.blocksClimb || terrainPassageOf(terrain) === 'open') return false;
  return !(terrain.isDoor && terrain.isDoorOpen);
}

/**
 * How high the ground stands at a point on the table.
 *
 * The floor unless something is standing there to be stood on. A face too sheer to climb is
 * not: a piece that cannot get up it cannot be put down on top of it either.
 *
 * A sloping block is read where it is walked on, so a piece climbs a ramp along it rather than
 * stepping up to the height of its far end. Given the table's raised ground, the floor stands where
 * the ground does and a block stands as far up as the ground lifts it; left out, the floor is flat, as
 * the height a piece is kept at is read.
 */
export function landingHeightAt(
  terrains: readonly Terrain[],
  gridSize: number,
  x: number,
  y: number,
  gridType: GridType = GridType.SQUARE,
  ground: GroundSurface = FLAT_GROUND
): number {
  return highestTopAt(terrains, gridSize, x, y, gridType, ground, canBeStoodOn);
}

/**
 * Whether a block is something a piece set down by force ends up on top of: whatever stands on the
 * floor but a door standing open and a block that lets everybody through. A face too sheer to climb is
 * no answer to a piece that never climbed it, thrown onto the tower by a trap or carried there by a switch.
 */
export function canBeSetOn(terrain: Terrain): boolean {
  if (surfaceOf(terrain) !== 'floor' || terrainPassageOf(terrain) === 'open') return false;
  return !(terrain.isDoor && terrain.isDoorOpen);
}

/**
 * How high a piece set down at a point by force stands there, with no ground raised, as the height a
 * piece is kept at is read: on top of the highest thing there it can be set on ({@link canBeSetOn}),
 * else on the floor.
 */
export function setDownHeightAt(
  terrains: readonly Terrain[],
  gridSize: number,
  x: number,
  y: number,
  gridType: GridType = GridType.SQUARE
): number {
  return highestTopAt(terrains, gridSize, x, y, gridType, FLAT_GROUND, canBeSetOn);
}

/** How high the highest top at a point stands of the blocks that pass `standsOn`, or the ground there. */
function highestTopAt(
  terrains: readonly Terrain[],
  gridSize: number,
  x: number,
  y: number,
  gridType: GridType,
  ground: GroundSurface,
  standsOn: (terrain: Terrain) => boolean
): number {
  let highest = ground.isFlat ? 0 : ground.heightAt(x / gridSize, y / gridSize) * gridSize;
  for (const terrain of terrains) {
    if (!standsOn(terrain)) continue;
    if (!terrainCovers(terrain, gridSize, x, y)) continue;
    const top = terrainTopPxAt(terrain, gridSize, gridType, x, y) + groundLiftOfBlock(ground, gridSize, terrain);
    if (top > highest) highest = top;
  }
  return highest;
}

/** How much room, in cells, a piece has to have over its head to walk under something. */
export const HEAD_ROOM_CELLS = 1;

/**
 * Where a piece sets out from, for how high it comes to stand: the height it is kept at, over the ground or over what
 * lifts the block it stands on, and how far the raised ground lifts it there (`pieceGroundLiftAt`), in table pixels.
 */
export interface StandingFrom {
  readonly ground: GroundSurface;
  readonly liftPx: number;
}

const ON_FLAT_GROUND: StandingFrom = { ground: FLAT_GROUND, liftPx: 0 };

/** What a piece may stand on at a point: how high over the board it is, and the height a piece on it is kept at. */
interface Footing {
  readonly over: number;
  readonly kept: number;
}

/**
 * How high a piece walking at a point from a height is kept there: how high it stands over the ground, or over what
 * lifts the block it stands on.
 *
 * The same as {@link landingHeightAt}, but that what hangs over the way, its top out of reach of one
 * step and room enough under it, as an arch or a bridge, is walked under rather than got up onto. One
 * already up there, or coming up to it by steps, walks on along the top of it. On raised ground the heights
 * are held against one another over the board, so that a bridge from cliff to cliff is walked onto from the
 * top of one, and under from the foot of it.
 */
export function walkedHeightAt(
  terrains: readonly Terrain[],
  gridSize: number,
  x: number,
  y: number,
  gridType: GridType,
  fromPx: number,
  from: StandingFrom = ON_FLAT_GROUND
): number {
  const setOut = fromPx + from.liftPx;
  let standing = floorAt(from.ground, gridSize, x, y);
  const overhead: { readonly foot: number; readonly top: Footing }[] = [];
  for (const terrain of terrains) {
    if (!canBeStoodOn(terrain) || !terrainCovers(terrain, gridSize, x, y)) continue;
    const top = topAt(from.ground, terrain, gridSize, gridType, x, y);
    const isOutOfReach = top.over > setOut && !isWalkableStep(top.over, setOut, gridSize);
    const under = undersideOf(terrain, top.kept, gridSize);
    const foot = under + (top.over - top.kept);
    if (isOutOfReach && under >= HEAD_ROOM_CELLS * gridSize - LEVEL_TOLERANCE_PX) overhead.push({ foot, top });
    else standing = higherOf(standing, top);
  }
  const hasRoom = overhead.every(({ foot }) => foot - standing.over >= HEAD_ROOM_CELLS * gridSize - LEVEL_TOLERANCE_PX);
  return (hasRoom ? standing : overhead.map(({ top }) => top).reduce(higherOf, standing)).kept;
}

/**
 * How high a piece carried over a point from a height is kept on what it could get onto there: the
 * highest top no higher than one step up from that height, or the floor. What stands too high to step
 * onto, as a wall, it stands at the foot of rather than on top of, and what hangs out of reach overhead
 * it stands under.
 */
export function footingHeightAt(
  terrains: readonly Terrain[],
  gridSize: number,
  x: number,
  y: number,
  gridType: GridType,
  fromPx: number,
  from: StandingFrom = ON_FLAT_GROUND
): number {
  const setOut = fromPx + from.liftPx;
  let standing = floorAt(from.ground, gridSize, x, y);
  for (const terrain of terrains) {
    if (!canBeStoodOn(terrain) || !terrainCovers(terrain, gridSize, x, y)) continue;
    const top = topAt(from.ground, terrain, gridSize, gridType, x, y);
    if (top.over <= setOut || isWalkableStep(top.over, setOut, gridSize)) standing = higherOf(standing, top);
  }
  return standing.kept;
}

/**
 * How high the underside of a block is at a point its top stands so high at, as both are kept: that of the tread there
 * for a stair that winds.
 */
function undersideOf(terrain: Terrain, topPx: number, gridSize: number): number {
  return windsUp(terrain) ? topPx - treadThickPx(terrain, gridSize) : terrain.altitude * gridSize;
}

/** The ground at a point, as something to stand on. */
function floorAt(ground: GroundSurface, gridSize: number, x: number, y: number): Footing {
  return { over: ground.isFlat ? 0 : ground.heightAt(x / gridSize, y / gridSize) * gridSize, kept: 0 };
}

/** The top of a block at a point, as something to stand on. */
function topAt(
  ground: GroundSurface,
  terrain: Terrain,
  gridSize: number,
  gridType: GridType,
  x: number,
  y: number
): Footing {
  const kept = terrainTopPxAt(terrain, gridSize, gridType, x, y);
  return { over: kept + groundLiftOfBlock(ground, gridSize, terrain), kept };
}

function higherOf(a: Footing, b: Footing): Footing {
  return b.over > a.over ? b : a;
}

/**
 * How high the ground stands in every cell of the grid, read at the middle of each cell.
 *
 * The same answer {@link landingHeightAt} gives, for the whole board at once: a piece walks
 * cell by cell and is put down in the middle of each, so that is where the ground under it is
 * read. The floor reads as nothing, and cells with no cell size to speak of read as floor. A square
 * of several cells is read at its middle too, which is where a piece moved onto it is put down.
 */
export function landingHeightsOn(
  grid: CellGrid,
  terrains: readonly Terrain[],
  ground: GroundSurface = FLAT_GROUND
): Float64Array {
  const heights = new Float64Array(cellCount(grid));
  if (grid.sizePx <= 0) return heights;
  if (isSquareGrid(grid)) {
    for (let square = 0; square < heights.length; square++) {
      const centre = cellCenterOf(grid, square);
      heights[square] = landingHeightAt(terrains, grid.fine.sizePx, centre.x, centre.y, grid.type, ground);
    }
    return heights;
  }
  if (!ground.isFlat) {
    for (let cell = 0; cell < heights.length; cell++) {
      const centre = cellCenterOf(grid, cell);
      heights[cell] = ground.heightAt(centre.x / grid.sizePx, centre.y / grid.sizePx) * grid.sizePx;
    }
  }
  for (const terrain of terrains) {
    if (!canBeStoodOn(terrain)) continue;
    const lift = groundLiftOfBlock(ground, grid.sizePx, terrain);
    forEachCellUnder(grid, terrain, (cell, cx, cy) => {
      const top = terrainTopPxAt(terrain, grid.sizePx, grid.type, cx, cy) + lift;
      if (top > heights[cell]) heights[cell] = top;
    });
  }
  return heights;
}

export { groundHeightsOn } from '@axe/domain/tabletop/ground/ground-heights';

/**
 * How close two heights have to be to count as one and the same ground.
 *
 * Blocks of a height are built to the same numbers and come out level to the last bit, so this
 * only covers the rounding a turned or sloping block brings with it.
 */
export const LEVEL_TOLERANCE_PX = 0.5;

/** Whether two heights are the same ground to walk along, rather than a step up or down. */
export function isLevelWith(heightPx: number, otherPx: number): boolean {
  return Math.abs(heightPx - otherPx) < LEVEL_TOLERANCE_PX;
}

/**
 * Whether the ground at one height is a step from the ground at another, rather than a climb.
 *
 * A cell is what a piece can get up or down without making anything of it. Higher than that
 * and the ground is a wall to whoever is below it, and a drop to whoever is on top.
 */
export function isWalkableStep(heightPx: number, fromPx: number, gridSize: number): boolean {
  return Math.abs(heightPx - fromPx) <= gridSize + LEVEL_TOLERANCE_PX;
}

/**
 * Which way the ground leans at a point on the table, or nothing where it is level.
 *
 * The lean of whatever a piece would be standing on there: the highest thing it could be put
 * down on, read where it stands rather than at that thing's highest corner.
 */
export function landingLeanAt(
  terrains: readonly Terrain[],
  gridSize: number,
  x: number,
  y: number,
  gridType: GridType = GridType.SQUARE
): SurfaceLean | null {
  let highest = 0;
  let leaning: SurfaceLean | null = null;
  for (const terrain of terrains) {
    if (!canBeStoodOn(terrain)) continue;
    if (!terrainCovers(terrain, gridSize, x, y)) continue;
    const top = terrainTopPxAt(terrain, gridSize, gridType, x, y);
    if (top < highest) continue;
    highest = top;
    leaning = terrainLeanAt(terrain, gridSize, gridType, x, y);
  }
  return leaning;
}

/**
 * How high a piece is, part way through a hop from one height to another.
 *
 * Read at a fraction of the way across. The rise is walked evenly and an arch is laid over
 * it, so the piece leaves the ground before the face it is getting over and comes down on the
 * far side of it rather than climbing the wall on the way past.
 */
export function hopHeightAt(progress: number, fromZ: number, toZ: number, liftPx: number): number {
  const along = clamp(progress, 0, 1);
  const arch = 4 * along * (1 - along);
  return fromZ + (toZ - fromZ) * along + liftPx * arch;
}

/**
 * How high a piece throws itself to clear the face it is getting over.
 *
 * Enough that it is over the ledge before it is above it, or the piece would be drawn walking
 * up through the wall and stepping out at the top. Going down wants no such throw: a piece
 * leaving a ledge steps off it and falls.
 */
export function hopLiftFor(fromZ: number, toZ: number, gridSize: number): number {
  return Math.max(gridSize * 0.3, Math.max(0, toZ - fromZ) * 0.8);
}
