import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import { besideCell, type BuiltOver, cellsBySide, cellsLookedTo, OFF_BOARD } from '@axe/domain/tabletop/cell-sides';
import { hexSideStepsAt, ORTHOGONAL_STEPS } from '@axe/domain/tabletop/cell-steps';
import {
  cellCenterOf,
  cellColRow,
  type CellGrid,
  cellIndexOf,
  type CellPoint,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { wallLinesOf } from '@axe/domain/tabletop/wall-line';
import {
  goesOnOver,
  isFrontDoorOf,
  LEANING_WALLS,
  SIDED_WALLS,
  standsAlone,
  type WallGap,
  type WallLook,
} from '@axe/domain/tabletop/wall-look';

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
 * One way a cell of wall reaches out from where its walls meet: the way it turns to, in degrees clockwise from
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
  /**
   * Whether a room lies on its left, and on its right, seen out along it from the middle of its cell; told of the walls
   * alone that are drawn otherwise out of doors (see `SIDED_WALLS`).
   */
  readonly indoors?: readonly [left: boolean, right: boolean];
  /**
   * Whether what its cell wears goes on past the side it runs to, over the next cell of the wall or a door made for it
   * (see `isFrontDoorOf`); told of the walls alone that keep what they wear to each cell.
   */
  readonly isOn?: boolean;
  /** Where it stands, for one that stands as the wall beside it does and not as its own (see {@link joinsStanding}). */
  readonly stands?: WallSpan;
}

/** How a wall stands: how high over the board its foot is, and how tall it is from there, in table pixels. */
export interface WallSpan {
  readonly basePx: number;
  readonly heightPx: number;
}

/**
 * One cell of a block drawn as a joined wall: where its walls meet, in table pixels, the arms it reaches out with, and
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
  /** What it wears itself, empty for plain wall, for one of a wall that keeps that to each cell (see `SIDED_WALLS`). */
  readonly wears?: WallLook | '';
}

/** How finely the way an arm turns is kept, so that a scene worked out again compares the same. */
const DEG_PLACES = 1000;

/**
 * How each block drawn as a wall reaches out to the walls beside it: from where they meet in every cell it
 * stands on (see `wallLinesOf`), an arm to each side of the cell where a block drawn as the same model stands, or a door,
 * as far as the side, so that its runs meet at their corners and at their junctions and run on into
 * the doors hung in them, on squares and on hexes alike, each cell's arms in the order they turn to
 * from east. A block that reaches out to nothing is left out, as are the doors, which are drawn as
 * they hang, but for those in a wall that runs past the middle of their cell, told where it does with no arms. Where a wall
 * turns between two cells of it, as from a side of a tower to one aslant, it is told of there with no arms as well, for its
 * corner to stand there. A pier stands alone, whole or broken off, reaching out to nothing and reached by nothing.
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
  const lines = wallLinesOf(grid, (cell) => {
    const beside = byCell.get(cell)?.filter(({ look }) => !standsAlone(look));
    if (!beside?.length) return undefined;
    const wall = beside.find(({ gap }) => !gap);
    return wall ? nameOf(wall.model) : '';
  });
  /**
   * Where a door or an arch over one cell stands where the wall it is in runs otherwise than through the middle of
   * that; null for any other.
   */
  const hungInLine = ({ cells: [cell, ...more] }: JoinableBlock): WallJoinCell | null => {
    if (more.length > 0 || !lines.isStraight(cell)) return null;
    const [middle, meet] = [cellCenterOf(grid, cell), lines.middleOf(cell)];
    return meet.x === middle.x && meet.y === middle.y ? null : { x: meet.x, y: meet.y, arms: [] };
  };
  let outside: ReadonlySet<number> | null = null;
  const roomsBeside = (cell: number): ((next: number) => readonly [boolean, boolean]) => {
    const open = (outside ??= outOfDoors(grid, byCell));
    const [beside, looks] = [cellsBySide(grid, cell), cellsLookedTo(cell, lines, grid)];
    const isRoom = (look: number) => look !== OFF_BOARD && !open.has(look);
    return (next) => {
      const side = beside.indexOf(next);
      return [isRoom(looks[side]), isRoom(looks[(side + 1) % looks.length])];
    };
  };
  for (const block of blocks) {
    if (block.gap) {
      const hung = hungInLine(block);
      if (hung) joins.set(block.owner, [hung]);
      continue;
    }
    const isSided = SIDED_WALLS.has(nameOf(block.model));
    const leansOn = LEANING_WALLS[nameOf(block.model)] ?? [];
    const ends: WallJoinCell[] = [];
    const alone = standsAlone(block.look);
    let reaches = alone;
    const cells = block.cells.map((index): WallJoinCell => {
      const [middle, meet] = [cellCenterOf(grid, index), lines.middleOf(index)];
      const { col, row } = cellColRow(grid, index);
      const arms: WallArm[] = [];
      const roomsOf = isSided && !alone ? roomsBeside(index) : null;
      for (const [dx, dy] of hex ? hexSideStepsAt(flatTop, col, row) : ORTHOGONAL_STEPS) {
        const next = cellIndexOf(grid, col + dx, row + dy);
        if (next < 0 || alone) continue;
        const beside = byCell.get(next) ?? [];
        const wall = beside.some((other) => !other.gap && other.model === block.model && !standsAlone(other.look));
        const filling = wall ? undefined : beside.find((other) => other.gap);
        const isLeant = !wall && beside.some((other) => !other.gap && leansOn.includes(nameOf(other.model)));
        if ((!wall && !filling && !isLeant) || !lines.joins(index, next)) continue;
        const gap = filling?.model === block.model ? filling.gap : null;
        const [own, other] = [dressedAt(index, block.model)?.look ?? null, dressedAt(next, block.model)];
        // One with sides keeps what it wears to its own cell, with nothing of it in the wall on either side.
        const look = isSided ? null : filling ? block.look : stretchLook(own, other?.look ?? null);
        const lookOf = !filling && look && look !== own ? other?.owner : undefined;
        const past = cellCenterOf(grid, next);
        const side = { x: (middle.x + past.x) / 2, y: (middle.y + past.y) / 2 };
        const isOn =
          isSided &&
          (goesOnOver(block.look, other?.look) || (!!filling && isFrontDoorOf(nameOf(filling.model), block.look)));
        arms.push({
          ...armTo(meet, side),
          ...(isOn ? { isOn } : {}),
          ...(gap ? { gap } : {}),
          ...(look ? { look } : {}),
          ...(lookOf ? { lookOf } : {}),
          ...(roomsOf ? { indoors: roomsOf(next) } : {}),
        });
        if (isSided && wall && next > index && turnsBetween(meet, side, lines.middleOf(next))) {
          ends.push({ ...side, arms: [], wears: '' });
        }
        if (isLeant) {
          // It goes on to where the wall it leans on stands, past the side of its own cell.
          const from = lines.middleOf(next);
          const indoors = roomsOf ? { indoors: roomsBeside(next)(index) } : {};
          ends.push({
            ...from,
            arms: [{ ...armTo(from, side), ...indoors }],
            ...(isSided ? { wears: '' as const } : {}),
          });
        }
      }
      reaches ||= arms.length > 0;
      const own = alone ? { look: block.look } : isSided ? { wears: block.look ?? ('' as const) } : {};
      return { x: meet.x, y: meet.y, arms: arms.sort((a, b) => a.deg - b.deg), ...own };
    });
    if (reaches) joins.set(block.owner, [...cells, ...ends]);
  }
  return withRunsCounted(joins);
}

/** The name a model goes by, for one that comes with the app. */
function nameOf(model: string): string {
  return bundledMapModelName(model) ?? model;
}

/** How much a wall has to turn between two cells for its corner to stand there, in degrees. */
const TURNS_FROM = 5;

/** Whether a wall that goes from one point to another by way of a third turns there. */
function turnsBetween(from: CellPoint, by: CellPoint, to: CellPoint): boolean {
  const came = Math.atan2(by.y - from.y, by.x - from.x);
  const goes = Math.atan2(to.y - by.y, to.x - by.x);
  const off = Math.abs(((goes - came) * 180) / Math.PI) % 360;
  return Math.min(off, 360 - off) > TURNS_FROM;
}

/** An arm from one point to another: the way it turns to and how long it is. */
function armTo(from: CellPoint, to: CellPoint): Pick<WallArm, 'deg' | 'lengthPx'> {
  const deg = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return {
    deg: Math.round(((deg + 360) % 360) * DEG_PLACES) / DEG_PLACES,
    lengthPx: Math.hypot(to.x - from.x, to.y - from.y),
  };
}

/**
 * Whether a cell is a way through left in a wall with nothing hung in it: one cell with what is built on either side of
 * it that parts the ground before it from the ground past it, and not so on past it, as a lane between two houses is.
 */
function isWayThrough(cell: number, grid: CellGrid, built: BuiltOver): boolean {
  if (!besideCell(grid, cell).some((next) => next >= 0 && built.has(next))) return false;
  const pinchedFrom = (at: number): number | null => {
    const beside = cellsBySide(grid, at);
    const half = beside.length / 2;
    const isBuilt = (side: number) => beside[side] >= 0 && built.has(beside[side]);
    const side = Array.from({ length: half }, (_, one) => one).find((one) => isBuilt(one) && isBuilt(one + half));
    return side ?? null;
  };
  if (pinchedFrom(cell) === null) return false;
  const beside = cellsBySide(grid, cell);
  const isOpen = (at: number) => beside[at] >= 0 && !built.has(beside[at]);
  // Open on one side of it alone, it is a nook between two walls that meet.
  const ways = beside.filter((_, at) => isOpen(at) && !isOpen((at + beside.length - 1) % beside.length));
  const past = beside.filter((_, at) => isOpen(at));
  return ways.length > 1 && past.every((next) => pinchedFrom(next) === null);
}

/**
 * The cells of a board that lie out of doors: those come to from its edge with nothing built between, and not by a way
 * through left in a wall.
 */
function outOfDoors(grid: CellGrid, built: BuiltOver): Set<number> {
  const outside = new Set<number>();
  const waiting: number[] = [];
  const reach = (cell: number) => {
    if (cell < 0 || built.has(cell) || outside.has(cell) || isWayThrough(cell, grid, built)) return;
    outside.add(cell);
    waiting.push(cell);
  };
  for (let col = 0; col < grid.cols; col++) [0, grid.rows - 1].forEach((row) => reach(cellIndexOf(grid, col, row)));
  for (let row = 0; row < grid.rows; row++) [0, grid.cols - 1].forEach((col) => reach(cellIndexOf(grid, col, row)));
  while (waiting.length > 0) besideCell(grid, waiting.pop()!).forEach(reach);
  return outside;
}

/** How far off a straight line two arms may turn from one another, in degrees. */
const STRAIGHT_WITHIN = 0.5;

/** Whether a wall runs straight on through a cell, whatever else joins it there, by the arms it reaches out from it with. */
export function runsStraight(arms: readonly Pick<WallArm, 'deg'>[]): boolean {
  return arms.some((one, at) =>
    arms.slice(at + 1).some((other) => Math.abs(other.deg - one.deg - 180) <= STRAIGHT_WITHIN)
  );
}

/** The cells of walls, each that a straight run of one look goes on through told how far along the run it stands. */
function withRunsCounted(joins: ReadonlyMap<string, WallJoinCell[]>): Map<string, WallJoinCell[]> {
  const spot = (x: number, y: number) => `${Math.round(x)}|${Math.round(y)}`;
  // Where the run a cell stands in comes from, for each that it goes on through.
  const from = new Map<string, string>();
  for (const { x, y, arms } of [...joins.values()].flat()) {
    if (arms.length !== 2 || !runsStraight(arms) || !arms[0].look || arms[0].look !== arms[1].look) continue;
    const second = arms[1];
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
