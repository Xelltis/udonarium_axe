import { hexSideStepsAt, ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import { cellCenterOf, cellColRow, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { standsAlone, type WallGap, type WallLook } from '@axe/domain/tabletop/wall-look';

/**
 * A block a wall may be joined to: the cells it stands on, the model it is drawn as, what it fills a gap
 * left in the wall with, a door or an arch walked under, or null for one that is wall, and the look its
 * wall wears where not the plain one.
 */
export interface JoinableBlock {
  readonly owner: string;
  readonly model: string;
  readonly gap: WallGap | null;
  readonly cells: readonly number[];
  readonly look?: WallLook;
  /** Which storey of a building it stands on; the ground where it says none. */
  readonly storey?: number;
}

/**
 * One way a cell of wall reaches out from its middle: the way it turns to, in degrees clockwise from
 * east, and how far, in table pixels; which of a door and an arch drawn as the same model it reaches out
 * to, where not to wall nor to a door of some other make, which the wall runs right up to;
 * and the look the stretch of wall it is half of wears, which is that of the cell at either end.
 */
export interface WallArm {
  readonly deg: number;
  readonly lengthPx: number;
  readonly gap?: WallGap;
  readonly look?: WallLook;
}

/**
 * One cell of a block drawn as a joined wall: its middle, in table pixels, the arms it reaches out with, and
 * for stone standing alone in it, which reaches out with none, the look it wears.
 */
export interface WallJoinCell {
  readonly x: number;
  readonly y: number;
  readonly arms: readonly WallArm[];
  readonly look?: WallLook;
}

/** How finely the way an arm turns is kept, so that a scene worked out again compares the same. */
const DEG_PLACES = 1000;

/**
 * How each block drawn as a wall reaches out to the walls beside it: from the middle of every cell it
 * stands on, an arm to each side of the cell where a block drawn as the same model stands, or a door,
 * as far as the side, so that its runs meet at their corners and at their junctions and run on into
 * the doors hung in them, on squares and on hexes alike, each cell's arms in the order they turn to
 * from east. A block that reaches out to nothing is left out, as are the doors, which are drawn as
 * they hang. A pier stands alone, whole or broken off, reaching out to nothing and reached by nothing.
 * Walls of one storey of a building reach out to none of another, over or under them.
 */
export function wallJoinsOf(grid: CellGrid, blocks: readonly JoinableBlock[]): Map<string, WallJoinCell[]> {
  const storeys = new Set(blocks.map(({ storey = 1 }) => storey));
  if (storeys.size < 2) return joinsOnStorey(grid, blocks);
  const on = (wanted: number) => blocks.filter(({ storey = 1 }) => storey === wanted);
  return new Map([...storeys].flatMap((storey) => [...joinsOnStorey(grid, on(storey))]));
}

function joinsOnStorey(grid: CellGrid, blocks: readonly JoinableBlock[]): Map<string, WallJoinCell[]> {
  const joins = new Map<string, WallJoinCell[]>();
  if (!(grid.sizePx > 0)) return joins;
  const byCell = new Map<number, JoinableBlock[]>();
  for (const block of blocks) {
    for (const cell of block.cells) {
      const held = byCell.get(cell);
      if (held) held.push(block);
      else byCell.set(cell, [block]);
    }
  }
  const lookAt = (cell: number, model: string) =>
    byCell.get(cell)?.find((block) => !block.gap && block.model === model && block.look)?.look ?? null;
  const hex = isHexGrid(grid.type);
  const flatTop = isFlatTopGrid(grid.type);
  for (const block of blocks) {
    if (block.gap) continue;
    const alone = standsAlone(block.look);
    let reaches = alone;
    const cells = block.cells.map((index): WallJoinCell => {
      const middle = cellCenterOf(grid, index);
      const { col, row } = cellColRow(grid, index);
      const arms: WallArm[] = [];
      for (const [dx, dy] of hex ? hexSideStepsAt(flatTop, col, row) : ORTHOGONAL_STEPS) {
        const next = cellIndexOf(grid, col + dx, row + dy);
        if (next < 0 || alone) continue;
        const beside = byCell.get(next) ?? [];
        const wall = beside.some((other) => !other.gap && other.model === block.model && !standsAlone(other.look));
        const filling = wall ? undefined : beside.find((other) => other.gap);
        if (!wall && !filling) continue;
        const gap = filling?.model === block.model ? filling.gap : null;
        const look = filling ? block.look : stretchLook(lookAt(index, block.model), lookAt(next, block.model));
        const to = cellCenterOf(grid, next);
        const deg = (Math.atan2(to.y - middle.y, to.x - middle.x) * 180) / Math.PI;
        arms.push({
          deg: Math.round(((deg + 360) % 360) * DEG_PLACES) / DEG_PLACES,
          lengthPx: Math.hypot(to.x - middle.x, to.y - middle.y) / 2,
          ...(gap ? { gap } : {}),
          ...(look ? { look } : {}),
        });
      }
      reaches ||= arms.length > 0;
      const own = alone ? { look: block.look } : {};
      return { x: middle.x, y: middle.y, arms: arms.sort((a, b) => a.deg - b.deg), ...own };
    });
    if (reaches) joins.set(block.owner, cells);
  }
  return joins;
}

/** The look of the stretch of wall between two cells: that of the one wearing any, the same from either end where both do. */
function stretchLook(one: WallLook | null, other: WallLook | null): WallLook | null {
  if (one && other) return one < other ? one : other;
  return one ?? other;
}
