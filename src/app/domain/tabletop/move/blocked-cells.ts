import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import {
  cellCenterOf,
  cellColRow,
  cellCount,
  CellGrid,
  cellIndexAt,
  cellIndexOf,
  forEachCellInBox,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { rectangleSegments, Segment, segmentsCross } from '@axe/domain/tabletop/los/segments';
import { CellWalls } from '@axe/domain/tabletop/move/cell-walls';
import { cellPxOf, isSquareGrid, squaresClosedBy } from '@axe/domain/tabletop/move/move-grid';
import { terrainPassageOf } from '@axe/domain/tabletop/move/terrain-passage';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { isInPost, windsUp } from '@axe/domain/tabletop/winding-stair';

/** How near a line a board has to lie to lie on it, in px. */
const ON_LINE_PX = 1e-3;
/** How many points a board is read at per cell along it, to find the cells it runs through. */
const READS_PER_CELL = 8;

/**
 * Whether a terrain piece stands in the way of a piece walking: a block on the floor with walls or a face too
 * sheer to climb, or one that says it lets nobody through; never one that says it lets everybody through
 * (see {@link terrainPassageOf}).
 *
 * An open door lets pieces through, and terrain that is not on the floor never blocks.
 */
export function terrainBlocksMovement(terrain: Terrain): boolean {
  if (surfaceOf(terrain) !== 'floor') return false;
  const passage = terrainPassageOf(terrain);
  if (passage === 'open') return false;
  if (passage === 'auto' && !terrain.hasWall && !terrain.blocksClimb) return false;
  return !(terrain.isDoor && terrain.isDoorOpen);
}

/**
 * What still stands in the way of a piece that means to jump.
 *
 * Height is no answer to a piece that can leave the ground, so a block it could get on top of
 * is somewhere to land rather than something to walk around. A face too sheer to climb is the
 * one thing a jump does not answer.
 */
export function terrainBlocksJump(terrain: Terrain): boolean {
  if (surfaceOf(terrain) !== 'floor') return false;
  const passage = terrainPassageOf(terrain);
  if (passage === 'open') return false;
  if (passage === 'auto' && !terrain.blocksClimb) return false;
  return !(terrain.isDoor && terrain.isDoorOpen);
}

/**
 * Whether a block stops a piece carried into it by hand at its face: a face too sheer to climb, or a
 * block that lets nobody through. A door standing open stops nothing, and nor does a block that lets
 * everybody through, sheer as its faces may be.
 */
export function terrainStopsHand(terrain: Terrain): boolean {
  if (terrain.isDoor && terrain.isDoorOpen) return false;
  const passage = terrainPassageOf(terrain);
  if (passage === 'open') return false;
  return terrain.blocksClimb || passage === 'shut';
}

/**
 * The cells covered by terrain that stops a piece, judged by `stops`: walking by default, or
 * {@link terrainBlocksJump} for a piece that jumps.
 *
 * A cell is covered where the block stands over its middle. A block that lets nobody through covers
 * as well the cells its outline runs through: on a hex board every hex it runs through, and on squares
 * the squares a board as thin as nothing runs through rather than along the side of. A board laid along
 * a side, and a block with thickness reaching over the line between two squares, shut the step across
 * it instead ({@link wallsByTerrain}).
 *
 * Empty for a grid with no cell size. On a grid of squares, the cells are worked out first and a
 * square is closed where they run right across it, as {@link squaresClosedBy} has it.
 */
export function blockedByTerrain(
  grid: CellGrid,
  terrains: readonly Terrain[],
  stops: (terrain: Terrain) => boolean = terrainBlocksMovement
): CellBits {
  if (isSquareGrid(grid)) return squaresClosedBy(grid, blockedByTerrain(grid.fine, terrains, stops));
  const bits = new CellBits(cellCount(grid));
  if (grid.sizePx <= 0) return bits;
  for (const terrain of terrains) {
    if (windsUp(terrain)) markPost(grid, terrain, bits);
    if (!stops(terrain)) continue;
    const box = terrainBoxOf(terrain, grid.sizePx);
    forEachCellInBox(grid, box.minX, box.minY, box.maxX, box.maxY, (cell) => bits.set(cell));
    if (terrainPassageOf(terrain) === 'shut' && (isHexGrid(grid.type) || isBoard(terrain))) {
      markCellsRunThrough(grid, terrain, bits);
    }
  }
  return bits;
}

/**
 * The sides between squares shut by the blocks that let nobody through: every side the way from the
 * middle of one square to the middle of the next crosses such a block, as a board laid along the line
 * between them does, however thin. A block over the middle of a square shuts the square itself
 * ({@link blockedByTerrain}). A hex board shuts no sides; a board there shuts the hexes it runs through.
 *
 * Empty for a grid with no cell size, and where no block says it lets nobody through, which leaves
 * every table built before a block could say so walking as it did.
 */
export function wallsByTerrain(grid: CellGrid, terrains: readonly Terrain[]): CellWalls {
  const walls = new CellWalls(cellCount(grid));
  if (grid.sizePx <= 0 || isHexGrid(grid.type)) return walls;
  const cellPx = cellPxOf(grid);
  for (const terrain of terrains) {
    if (terrainPassageOf(terrain) !== 'shut' || !terrainBlocksMovement(terrain)) continue;
    const outline = outlineOf(terrain, cellPx);
    const box = terrainBoxOf(terrain, cellPx);
    const reach = grid.sizePx;
    forEachCellInBox(grid, box.minX - reach, box.minY - reach, box.maxX + reach, box.maxY + reach, (cell) => {
      const { col, row } = cellColRow(grid, cell);
      for (const next of [cellIndexOf(grid, col + 1, row), cellIndexOf(grid, col, row + 1)]) {
        if (next < 0) continue;
        if (wayCrosses(cellCenterOf(grid, cell), cellCenterOf(grid, next), outline)) walls.close(cell, next);
      }
    });
  }
  return walls;
}

/** The sides of a block as it stands on the table, turned as it is turned. */
function outlineOf(terrain: Terrain, cellPx: number): Segment[] {
  return rectangleSegments(
    terrain.location.x,
    terrain.location.y,
    terrain.width * cellPx,
    terrain.depth * cellPx,
    terrain.rotate
  );
}

/** Whether the way between two points runs into or across a block's outline. */
function wayCrosses(
  from: { x: number; y: number },
  to: { x: number; y: number },
  outline: readonly Segment[]
): boolean {
  return outline.some((side) => segmentsCross(from.x, from.y, to.x, to.y, side.x1, side.y1, side.x2, side.y2));
}

/**
 * Marks the cell whose middle the post of a stair that winds stands on, where there is one: its treads are walked up,
 * and that is walked round.
 */
function markPost(grid: CellGrid, stair: Terrain, bits: CellBits): void {
  const cellPx = cellPxOf(grid);
  const x = stair.location.x + (stair.width * cellPx) / 2;
  const y = stair.location.y + (stair.depth * cellPx) / 2;
  const cell = cellIndexAt(grid, x, y);
  if (cell < 0) return;
  const middle = cellCenterOf(grid, cell);
  if (isInPost(stair, cellPx, middle.x, middle.y)) bits.set(cell);
}

/** Whether a block is a board, as thin as nothing one way. */
function isBoard(terrain: Terrain): boolean {
  return !(terrain.width > 0) || !(terrain.depth > 0);
}

/**
 * Marks the cells a block's outline runs through, reading it a few times a cell along each side. On
 * squares a side lying along a line between squares runs through none of them.
 */
function markCellsRunThrough(grid: CellGrid, terrain: Terrain, bits: CellBits): void {
  const squares = !isHexGrid(grid.type);
  for (const side of outlineOf(terrain, grid.sizePx)) {
    const length = Math.hypot(side.x2 - side.x1, side.y2 - side.y1);
    if (length <= 0) continue;
    if (squares && liesAlongLine(side, grid.sizePx)) continue;
    const count = Math.max(1, Math.ceil((length / grid.sizePx) * READS_PER_CELL));
    for (let step = 0; step <= count; step++) {
      const part = step / count;
      const cell = cellIndexAt(grid, side.x1 + (side.x2 - side.x1) * part, side.y1 + (side.y2 - side.y1) * part);
      if (cell >= 0 && cell < bits.count) bits.set(cell);
    }
  }
}

/** Whether a side runs straight along one of the lines between squares. */
function liesAlongLine(side: Segment, cellPx: number): boolean {
  const onLine = (at: number) => Math.abs(at / cellPx - Math.round(at / cellPx)) * cellPx < ON_LINE_PX;
  if (Math.abs(side.x1 - side.x2) < ON_LINE_PX) return onLine(side.x1);
  if (Math.abs(side.y1 - side.y2) < ON_LINE_PX) return onLine(side.y1);
  return false;
}
