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
 * and the look the stretch of wall it is half of wears, which is that of the cell at either end, with the
 * block that look was taken from where it is the one beside.
 */
export interface WallArm {
  readonly deg: number;
  readonly lengthPx: number;
  readonly gap?: WallGap;
  readonly look?: WallLook;
  readonly lookOf?: string;
  /** Where it stands, for one that stands as the wall beside it does and not as its own (see {@link joinsStanding}). */
  readonly stands?: WallSpan;
}

/** How a wall stands: how high over the board its foot is, and how tall it is from there, in table pixels. */
export interface WallSpan {
  readonly basePx: number;
  readonly heightPx: number;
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
  /**
   * For one a straight run of wall of one look goes on through, how many cells on it stands from where that run begins,
   * counted from one: what a kit puts up a post by that is not in every cell (see `WallKit.posts`).
   */
  readonly along?: number;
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
  const dressedAt = (cell: number, model: string) =>
    byCell.get(cell)?.find((block) => !block.gap && block.model === model && block.look);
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
        const [own, other] = [dressedAt(index, block.model)?.look ?? null, dressedAt(next, block.model)];
        const look = filling ? block.look : stretchLook(own, other?.look ?? null);
        const lookOf = !filling && look && look !== own ? other?.owner : undefined;
        const to = cellCenterOf(grid, next);
        const deg = (Math.atan2(to.y - middle.y, to.x - middle.x) * 180) / Math.PI;
        arms.push({
          deg: Math.round(((deg + 360) % 360) * DEG_PLACES) / DEG_PLACES,
          lengthPx: Math.hypot(to.x - middle.x, to.y - middle.y) / 2,
          ...(gap ? { gap } : {}),
          ...(look ? { look } : {}),
          ...(lookOf ? { lookOf } : {}),
        });
      }
      reaches ||= arms.length > 0;
      const own = alone ? { look: block.look } : {};
      return { x: middle.x, y: middle.y, arms: arms.sort((a, b) => a.deg - b.deg), ...own };
    });
    if (reaches) joins.set(block.owner, cells);
  }
  return withRunsCounted(joins);
}

/** How far off a straight line two arms may turn from one another, in degrees. */
const STRAIGHT_WITHIN = 0.5;

/** The cells of walls, each that a straight run of one look goes on through told how far along the run it stands. */
function withRunsCounted(joins: ReadonlyMap<string, WallJoinCell[]>): Map<string, WallJoinCell[]> {
  const spot = (x: number, y: number) => `${Math.round(x)}|${Math.round(y)}`;
  // Where the run a cell stands in comes from, for each that it goes on through.
  const from = new Map<string, string>();
  for (const { x, y, arms } of [...joins.values()].flat()) {
    if (arms.length !== 2 || !arms[0].look || arms[0].look !== arms[1].look) continue;
    const [first, second] = arms;
    if (Math.abs(second.deg - first.deg - 180) > STRAIGHT_WITHIN) continue;
    const back = (second.deg * Math.PI) / 180;
    const reach = second.lengthPx * 2;
    from.set(spot(x, y), spot(x + Math.cos(back) * reach, y + Math.sin(back) * reach));
  }
  if (from.size < 1) return new Map(joins);
  const counted = new Map<string, number>();
  const alongAt = (at: string): number => {
    const run: string[] = [];
    let here = at;
    while (from.has(here) && !counted.has(here)) {
      run.push(here);
      here = from.get(here)!;
    }
    let count = counted.get(here) ?? 0;
    for (const passed of run.reverse()) counted.set(passed, ++count);
    return counted.get(at)!;
  };
  return new Map(
    [...joins].map(([owner, cells]) => [
      owner,
      cells.map((cell) => {
        const at = spot(cell.x, cell.y);
        return from.has(at) ? { ...cell, along: alongAt(at) } : cell;
      }),
    ])
  );
}

/**
 * The cells of a wall with each arm that wears the look of the wall beside it standing as that one does, so that a pair
 * of paper doors or of panels is as tall in both its halves where one of them hangs in a wall that reaches further
 * down. The very same cells where every arm stands as its own wall does.
 */
export function joinsStanding(
  owner: string,
  cells: readonly WallJoinCell[],
  spanOf: (owner: string) => WallSpan | undefined
): readonly WallJoinCell[] {
  if (!cells.some(({ arms }) => arms.some(({ lookOf }) => lookOf !== undefined))) return cells;
  const own = spanOf(owner);
  const standing = (arm: WallArm): WallArm => {
    const stands = arm.lookOf === undefined ? undefined : spanOf(arm.lookOf);
    if (!stands || (stands.basePx === own?.basePx && stands.heightPx === own.heightPx)) return arm;
    return { ...arm, stands };
  };
  let isChanged = false;
  const stood = cells.map((cell) => {
    const arms = cell.arms.map(standing);
    if (arms.every((arm, index) => arm === cell.arms[index])) return cell;
    isChanged = true;
    return { ...cell, arms };
  });
  return isChanged ? stood : cells;
}

/** The look of the stretch of wall between two cells: that of the one wearing any, the same from either end where both do. */
function stretchLook(one: WallLook | null, other: WallLook | null): WallLook | null {
  if (one && other) return one < other ? one : other;
  return one ?? other;
}
