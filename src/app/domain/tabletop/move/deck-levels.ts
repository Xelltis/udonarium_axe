import { cellCenterOf, cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { groundLiftOfBlock, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import {
  canBeStoodOn,
  HEAD_ROOM_CELLS,
  isWalkableStep,
  landingHeightsOn,
  LEVEL_TOLERANCE_PX,
} from '@axe/domain/tabletop/move/landing-height';
import { isSquareGrid } from '@axe/domain/tabletop/move/move-grid';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { forEachCellUnder, terrainCovers } from '@axe/domain/tabletop/terrain-box';
import { terrainTopPxAt } from '@axe/domain/tabletop/terrain-slope-surface';

/** The level of a cell that is its ground. */
export const GROUND_LEVEL = 0;

/** What hangs over a cell to be walked on or under: how high over the board its top and its underside are, in table pixels. */
interface Deck {
  readonly top: number;
  readonly foot: number;
}

/**
 * The places a piece may stand at in each cell of a board some of which is walked on two levels, as over and under a
 * bridge: the ground of the cell, or the top of a block built up from it, and the tops of the decks over it, from the
 * lowest, numbered from one on.
 */
export interface DeckLevels {
  /** How many levels any cell has, its ground among them. */
  readonly count: number;
  /** Whether anything hangs over a cell. */
  hangsOver(cell: number): boolean;
  /** How high a level of a cell is over the board, in table pixels. */
  heightOf(cell: number, level: number): number;
  /** The level of a cell nearest to a height over the board. */
  levelNear(cell: number, heightPx: number): number;
  /**
   * The level a piece comes to that walks onto a cell from a height over the board: the highest within a step of it,
   * or -1 where none is, as at the foot of a cliff, or where a deck hangs too low over the ground to be walked under.
   */
  levelFrom(cell: number, fromPx: number): number;
  /**
   * The level a step comes to from a cell, on a level of it, onto the next, or -1 where there is no such step. From
   * ground to ground it is told by the ground alone, whatever is built on it, as it is on a board of one level.
   */
  onto(cell: number, from: number, level: number): number;
}

/** Whether a block hangs over the ground with room to walk under it, and is walked on, as a bridge or an upper floor is. */
export function isDeck(terrain: Terrain): boolean {
  return terrain.altitude >= HEAD_ROOM_CELLS && !terrain.hasWall && canBeStoodOn(terrain);
}

/** The levels of a board, or null for one no deck hangs over, which is walked as it always was. */
export function deckLevelsOn(
  grid: CellGrid,
  cellPx: number,
  terrains: readonly Terrain[],
  ground: GroundSurface,
  groundHeights: Float64Array | null
): DeckLevels | null {
  const over = new Map<number, Deck[]>();
  for (const terrain of terrains) {
    if (!isDeck(terrain)) continue;
    const lift = groundLiftOfBlock(ground, cellPx, terrain);
    const foot = terrain.altitude * cellPx + lift;
    forEachCovered(grid, cellPx, terrain, (cell, x, y) => {
      const deck = { top: terrainTopPxAt(terrain, cellPx, grid.type, x, y) + lift, foot };
      const held = over.get(cell);
      if (held) held.push(deck);
      else over.set(cell, [deck]);
    });
  }
  if (over.size < 1) return null;
  for (const decks of over.values()) decks.sort((a, b) => a.top - b.top);
  const total = cellCount(grid);
  const groundOf = (cell: number) => (cell >= 0 && cell < total ? (groundHeights?.[cell] ?? 0) : 0);
  const built = landingHeightsOn(
    grid,
    terrains.filter((terrain) => !isDeck(terrain)),
    ground
  );
  const floorOf = (cell: number) => built[cell] ?? 0;
  const heightOf = (cell: number, level: number) =>
    level === GROUND_LEVEL ? floorOf(cell) : (over.get(cell)?.[level - 1]?.top ?? floorOf(cell));
  const levelsOf = (cell: number) => (over.get(cell)?.length ?? 0) + 1;
  const isRoomAt = (cell: number, height: number) => {
    const above = over.get(cell)?.find(({ foot, top }) => top > height + LEVEL_TOLERANCE_PX && foot > height - cellPx);
    return !above || above.foot - height >= HEAD_ROOM_CELLS * cellPx - LEVEL_TOLERANCE_PX;
  };
  const levelFrom = (cell: number, fromPx: number) => {
    for (let level = levelsOf(cell) - 1; level >= GROUND_LEVEL; level--) {
      const height = heightOf(cell, level);
      if (isWalkableStep(height, fromPx, cellPx) && isRoomAt(cell, height)) return level;
    }
    return -1;
  };
  return {
    count: Math.max(...[...over.values()].map((decks) => decks.length)) + 1,
    hangsOver: (cell) => over.has(cell),
    heightOf,
    levelNear: (cell, heightPx) => {
      let nearest = GROUND_LEVEL;
      for (let level = 1; level < levelsOf(cell); level++) {
        if (Math.abs(heightOf(cell, level) - heightPx) < Math.abs(heightOf(cell, nearest) - heightPx)) nearest = level;
      }
      return nearest;
    },
    levelFrom,
    onto: (cell, from, level) => {
      const onto = levelFrom(cell, heightOf(from, level));
      if (onto >= 0 || level !== GROUND_LEVEL) return onto;
      const isStep = isWalkableStep(groundOf(cell), groundOf(from), cellPx) && isRoomAt(cell, groundOf(cell));
      return isStep ? GROUND_LEVEL : -1;
    },
  };
}

/** Calls back for every cell whose middle a block covers, on a board of cells or of squares of several of them. */
function forEachCovered(
  grid: CellGrid,
  cellPx: number,
  terrain: Terrain,
  visit: (cell: number, x: number, y: number) => void
): void {
  if (!isSquareGrid(grid)) {
    forEachCellUnder(grid, terrain, visit);
    return;
  }
  for (let square = 0; square < cellCount(grid); square++) {
    const { x, y } = cellCenterOf(grid, square);
    if (terrainCovers(terrain, cellPx, x, y)) visit(square, x, y);
  }
}
