import type { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCenterOf, cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { groundLiftOfBlock, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { blockedByTerrain, terrainBlocksMovement, wallsByTerrain } from '@axe/domain/tabletop/move/blocked-cells';
import type { CellWalls } from '@axe/domain/tabletop/move/cell-walls';
import {
  canBeStoodOn,
  HEAD_ROOM_CELLS,
  isWalkableStep,
  landingHeightsOn,
  LEVEL_TOLERANCE_PX,
} from '@axe/domain/tabletop/move/landing-height';
import { isSquareGrid } from '@axe/domain/tabletop/move/move-grid';
import { storeyFloorOf, storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { type Terrain } from '@axe/domain/tabletop/terrain';
import { forEachCellUnder, terrainCovers } from '@axe/domain/tabletop/terrain-box';
import { terrainTopPxAt } from '@axe/domain/tabletop/terrain-slope-surface';
import { isInPost, treadThickPx, windsUp } from '@axe/domain/tabletop/winding-stair';

/** The level of a cell that is its ground. */
export const GROUND_LEVEL = 0;

/** What hangs over a cell to be walked on or under: how high over the board its top and its underside are, in table pixels. */
interface Deck {
  top: number;
  readonly foot: number;
  /** Which storey it is of; the first where it is of no building, as a bridge. */
  readonly storey: number;
}

/** What is built on a storey over the ground that shuts its cells, and the sides between them, to whoever walks there. */
export interface StoreyClosed {
  readonly blocked: CellBits;
  readonly walls: CellWalls;
}

/**
 * The places a piece may stand at in each cell of a board some of which is walked on two levels, as over and under a
 * bridge: the ground of the cell, or the top of a block built up from it, and the tops of the decks over it, from the
 * lowest, numbered from one on.
 */
export interface DeckLevels {
  /** How many levels any cell has, its ground among them. */
  readonly count: number;
  /** Which storey a level of a cell is of: the first for its ground, and for whatever is of no building. */
  storeyOn(cell: number, level: number): number;
  /** The storeys over the ground there are, each with what is built on it. */
  readonly storeys: ReadonlyMap<number, StoreyClosed>;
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

/**
 * Whether a block hangs over the ground with room to walk under it, and is walked on, as a bridge or an upper floor is;
 * or as the treads of a stair that winds are, each as high as it is there.
 */
export function isDeck(terrain: Terrain): boolean {
  if (windsUp(terrain)) return canBeStoodOn(terrain);
  if (terrain.altitude < HEAD_ROOM_CELLS || !canBeStoodOn(terrain)) return false;
  return !terrain.hasWall || storeyFloorOf(terrain) !== null;
}

/** Whether what is built on a storey is walked round there: what stands no higher than a step is stepped onto instead. */
function shutsStorey(terrain: Terrain): boolean {
  return terrainBlocksMovement(terrain) && !canBeStoodOn(terrain);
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
    const thick = windsUp(terrain) ? treadThickPx(terrain, cellPx) : null;
    forEachCovered(grid, cellPx, terrain, (cell, x, y) => {
      if (thick !== null && isInPost(terrain, cellPx, x, y)) return;
      const top = terrainTopPxAt(terrain, cellPx, grid.type, x, y) + lift;
      const foot = thick === null ? terrain.altitude * cellPx + lift : top - thick;
      const deck = { top, foot, storey: storeyOf(terrain) };
      const held = over.get(cell);
      if (held) held.push(deck);
      else over.set(cell, [deck]);
    });
  }
  if (over.size < 1) return null;
  // What is stood on over the floor of a storey, as the steps of a stair, is how high that storey is there.
  const upper = terrains.filter((terrain) => storeyOf(terrain) > 1 && !isDeck(terrain));
  for (const terrain of upper.filter(canBeStoodOn)) {
    const lift = groundLiftOfBlock(ground, cellPx, terrain);
    forEachCovered(grid, cellPx, terrain, (cell, x, y) => {
      const floor = over.get(cell)?.find(({ storey }) => storey === storeyOf(terrain));
      if (floor) floor.top = Math.max(floor.top, terrainTopPxAt(terrain, cellPx, grid.type, x, y) + lift);
    });
  }
  for (const decks of over.values()) decks.sort((a, b) => a.top - b.top);
  const storeys = new Map<number, StoreyClosed>();
  for (const storey of new Set(terrains.map(storeyOf).filter((one) => one > 1))) {
    const built = upper.filter((terrain) => storeyOf(terrain) === storey);
    storeys.set(storey, {
      blocked: blockedByTerrain(grid, built, shutsStorey),
      walls: wallsByTerrain(grid, built.filter(shutsStorey)),
    });
  }
  const total = cellCount(grid);
  const groundOf = (cell: number) => (cell >= 0 && cell < total ? (groundHeights?.[cell] ?? 0) : 0);
  const built = landingHeightsOn(
    grid,
    terrains.filter((terrain) => !isDeck(terrain) && storeyOf(terrain) < 2),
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
    storeyOn: (cell, level) => (level === GROUND_LEVEL ? 1 : (over.get(cell)?.[level - 1]?.storey ?? 1)),
    storeys,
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
      const at = heightOf(from, level);
      const onto = levelFrom(cell, at);
      if (onto >= 0 || level !== GROUND_LEVEL) return onto;
      // What stands on the ground there and would be stepped onto, as a gun under a low deck, leaves no room over itself.
      if (isWalkableStep(floorOf(cell), at, cellPx) && !isRoomAt(cell, floorOf(cell))) return -1;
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
