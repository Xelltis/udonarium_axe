import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, isWall, isWallDoor } from '@axe/domain/map-editor/thing-catalogue';
import { isKitWall } from '@axe/domain/map-editor/thing-look';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import {
  cellCenterOf,
  cellColRow,
  type CellGrid,
  cellIndexAt,
  cellIndexOf,
  type CellPoint,
  sameCellPlaces,
} from '@axe/domain/tabletop/fog/cell-grid';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { type WallLines, wallLinesOf } from '@axe/domain/tabletop/wall-line';
import { STRAIGHT_WALLS } from '@axe/domain/tabletop/wall-look';

/** What closes a cell off: a stretch of wall, a door in one, or an arch walked under. */
export type BuiltKind = 'wall' | 'door' | 'arch';

/** What is built on a cell, and the thing of the map it is. */
export interface Built {
  readonly kind: BuiltKind;
  readonly thing: SceneThing;
}

/** What is built on the cells of a board, by the index of each. */
export type BuiltCells = ReadonlyMap<number, Built>;

/** A stretch of floor closed off all round, however it came to be. */
export interface MapRoom {
  /** The cells of its floor. */
  readonly cells: ReadonlySet<number>;
  /** The cells of what closes it off, corners among them. */
  readonly border: ReadonlySet<number>;
}

/** A rectangle of cells, its walls among them. */
export interface CellBox {
  readonly col: number;
  readonly row: number;
  readonly width: number;
  readonly height: number;
}

/** The kind of thing a thing is among those that close a room off, or null for one that does not. */
export function builtKindOf(thing: SceneThing): BuiltKind | null {
  if (isWallDoor(thing)) return 'door';
  if (thing.look.wallLook === 'arch') return 'arch';
  return isKitWall(thing) || isWall(thing) ? 'wall' : null;
}

/** The cells of a board a thing stands over: those of its footprint on squares, and on hexes the one under its middle. */
export function cellsUnderThing({ x, y, width, depth, turn }: SceneThing, grid: CellGrid): number[] {
  if (isHexGrid(grid.type)) {
    const cell = cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
    return cell < 0 ? [] : [cell];
  }
  const aside = ((turn % 180) + 180) % 180 !== 0;
  const across = Math.max(1, Math.round(aside ? depth : width));
  const down = Math.max(1, Math.round(aside ? width : depth));
  const left = Math.floor(x - across / 2 + 0.5);
  const top = Math.floor(y - down / 2 + 0.5);
  return Array.from({ length: across * down }, (_, index) =>
    cellIndexOf(grid, left + (index % across), top + Math.floor(index / across))
  ).filter((cell) => cell >= 0);
}

const OVER: Readonly<Record<BuiltKind, number>> = { wall: 0, arch: 1, door: 2 };

/** What is built on each cell; where a door or an arch stands on a cell with a wall, it is what the cell is. */
export function builtOn(things: readonly SceneThing[], grid: CellGrid): Map<number, Built> {
  const built = new Map<number, Built>();
  for (const thing of things) {
    const kind = builtKindOf(thing);
    if (!kind) continue;
    for (const cell of cellsUnderThing(thing, grid)) {
      const held = built.get(cell);
      if (!held || OVER[kind] >= OVER[held.kind]) built.set(cell, { kind, thing });
    }
  }
  return built;
}

/** The cells round a cell, those at its corners among them on squares. */
export function aroundCell(grid: CellGrid, cell: number): number[] {
  if (isHexGrid(grid.type)) return besideCell(grid, cell).filter((one) => one >= 0);
  const { col, row } = cellColRow(grid, cell);
  return SQUARE_STEPS_WITH_CORNERS.map(([dx, dy]) => cellIndexOf(grid, col + dx, row + dy)).filter((one) => one >= 0);
}

/** What is built at the corners of a room on hexes, which touches none of its floor there and goes on to no other wall. */
export function cornersPast(border: ReadonlySet<number>, built: BuiltCells, grid: CellGrid): number[] {
  const past = new Set([...border].flatMap((cell) => aroundCell(grid, cell)).filter((cell) => built.has(cell)));
  return [...past].filter(
    (cell) => !border.has(cell) && aroundCell(grid, cell).every((near) => !built.has(near) || border.has(near))
  );
}

/** The one of some cells whose middle, or whatever point of each is told, is the nearest to a thing; -1 for none of them. */
export function nearestCell(
  { x, y }: Pick<SceneThing, 'x' | 'y'>,
  cells: readonly number[],
  grid: CellGrid,
  middleOf = (cell: number) => cellCenterOf(grid, cell)
): number {
  const far = (cell: number) => {
    const at = middleOf(cell);
    return Math.hypot(at.x - x * grid.sizePx, at.y - y * grid.sizePx);
  };
  return cells.length < 1 ? -1 : cells.reduce((best, one) => (far(one) < far(best) ? one : best));
}

/**
 * The cell of open floor or ground a thing stands on: the one its middle is over, or for one right against a wall, the
 * one before that on the side it lies.
 */
export function groundUnder(thing: SceneThing, built: BuiltCells, grid: CellGrid): number {
  const cell = cellIndexAt(grid, thing.x * grid.sizePx, thing.y * grid.sizePx);
  if (!built.has(cell)) return cell;
  return nearestCell(
    thing,
    aroundCell(grid, cell).filter((one) => !built.has(one)),
    grid
  );
}

/**
 * The room a cell of floor is of: all the floor reached from it without going through anything built. Null for a
 * cell something is built on, and for floor that runs out to the edge of the board, which nothing closes off.
 */
export function roomAt(built: BuiltCells, grid: CellGrid, cell: number): MapRoom | null {
  if (cell < 0 || built.has(cell)) return null;
  const cells = new Set([cell]);
  const waiting = [cell];
  while (waiting.length > 0) {
    for (const beside of besideCell(grid, waiting.pop()!)) {
      if (beside < 0) return null;
      if (cells.has(beside) || built.has(beside)) continue;
      cells.add(beside);
      waiting.push(beside);
    }
  }
  const border = new Set<number>();
  for (const floor of cells) for (const near of aroundCell(grid, floor)) if (built.has(near)) border.add(near);
  if (isHexGrid(grid.type)) for (const corner of cornersPast(border, built, grid)) border.add(corner);
  return { cells, border };
}

/** The cells of the border of a room that close off another room as well, which stay where one of the two goes. */
export function sharedBorder(room: MapRoom, built: BuiltCells, grid: CellGrid): Set<number> {
  const weighed = new Map<number, boolean>();
  const isOtherRoom = (cell: number): boolean => {
    const known = weighed.get(cell);
    if (known !== undefined) return known;
    const other = roomAt(built, grid, cell);
    for (const one of other?.cells ?? [cell]) weighed.set(one, other !== null);
    return other !== null;
  };
  return new Set(
    [...room.border].filter((cell) =>
      aroundCell(grid, cell).some((near) => !built.has(near) && !room.cells.has(near) && isOtherRoom(near))
    )
  );
}

/** The rectangle the cells of a room and of its border lie in. */
export function boxOfRoom({ cells, border }: MapRoom, grid: CellGrid): CellBox {
  const spots = [...cells, ...border].map((cell) => cellColRow(grid, cell));
  const cols = spots.map(({ col }) => col);
  const rows = spots.map(({ row }) => row);
  const [col, row] = [Math.min(...cols), Math.min(...rows)];
  return { col, row, width: Math.max(...cols) - col + 1, height: Math.max(...rows) - row + 1 };
}

/** The rectangle of cells from one to another, whichever way it was drawn. */
export function boxBetween(grid: CellGrid, from: number, to: number): CellBox {
  const [a, b] = [cellColRow(grid, from), cellColRow(grid, to)];
  const [col, row] = [Math.min(a.col, b.col), Math.min(a.row, b.row)];
  return { col, row, width: Math.abs(a.col - b.col) + 1, height: Math.abs(a.row - b.row) + 1 };
}

/**
 * How much of a side of a rectangle has to run right beside walls for it to lean on them: so many cells at least, and
 * so much of it.
 */
const LEANS_FROM = 3;
const LEANS_SHARE = 0.4;

/**
 * A rectangle a room is drawn over with each side that runs right beside a wall there already laid on that wall, for the
 * two rooms to share it rather than to stand with two walls side by side. A side that is on walls as it is stays there.
 */
export function boxLeantOn(box: CellBox, built: BuiltCells, grid: CellGrid): CellBox {
  if (built.size < 1) return box;
  let { col: left, row: top } = box;
  let [right, foot] = [box.col + box.width - 1, box.row + box.height - 1];
  const wallsAlong = (isColumn: boolean, at: number) => {
    const [from, to] = isColumn ? [top + 1, foot] : [left + 1, right];
    let count = 0;
    for (let along = from; along < to; along++) {
      if (built.has(isColumn ? cellIndexOf(grid, at, along) : cellIndexOf(grid, along, at))) count++;
    }
    return { count, share: count / Math.max(1, to - from) };
  };
  const leant = (isColumn: boolean, at: number, out: number): number => {
    if (wallsAlong(isColumn, at).share >= LEANS_SHARE) return at;
    const [found] = [at + out, at - out].filter((beside) => {
      const { count, share } = wallsAlong(isColumn, beside);
      return count >= LEANS_FROM && share >= LEANS_SHARE;
    });
    return found ?? at;
  };
  [left, right] = [leant(true, left, -1), leant(true, right, 1)];
  [top, foot] = [leant(false, top, -1), leant(false, foot, 1)];
  return { col: left, row: top, width: right - left + 1, height: foot - top + 1 };
}

/** All of the cells of a rectangle that are on the board, row by row. */
export function cellsInBox({ col, row, width, height }: CellBox, grid: CellGrid): number[] {
  return Array.from({ length: width * height }, (_, at) =>
    cellIndexOf(grid, col + (at % width), row + Math.floor(at / width))
  ).filter((cell) => cell >= 0);
}

/**
 * The cells round the edge of a rectangle, and those inside it. A corner of hexes that closes nothing off, with the
 * cells on either side of it next to one another already, is left out: a wall there would only stand in a clump.
 */
export function cellsOfBox(box: CellBox, grid: CellGrid, wall = ''): { edge: number[]; inside: number[] } {
  const edge: number[] = [];
  const inside: number[] = [];
  for (let dy = 0; dy < box.height; dy++) {
    for (let dx = 0; dx < box.width; dx++) {
      const cell = cellIndexOf(grid, box.col + dx, box.row + dy);
      if (cell < 0) continue;
      const isEdge = dx === 0 || dy === 0 || dx === box.width - 1 || dy === box.height - 1;
      (isEdge ? edge : inside).push(cell);
    }
  }
  if (!isHexGrid(grid.type) || inside.length < 1 || STRAIGHT_WALLS.has(bundledNameOf(wall))) return { edge, inside };
  const [round, floor] = [new Set(edge), new Set(inside)];
  const isSpare = (cell: number) => {
    const near = aroundCell(grid, cell);
    const beside = near.filter((one) => round.has(one));
    return (
      !near.some((one) => floor.has(one)) && beside.length === 2 && aroundCell(grid, beside[0]).includes(beside[1])
    );
  };
  return { edge: edge.filter((cell) => !isSpare(cell)), inside };
}

/**
 * How the walls of each map run, with the grid they were read on: where they meet is told in pixels, by how large its
 * cells are.
 */
const linesFound = new WeakMap<BuiltCells, { readonly grid: CellGrid; readonly lines: WallLines }>();

/** How the walls built on the cells of a map run (see {@link wallLinesOf}). */
export function wallLinesIn(built: BuiltCells, grid: CellGrid): WallLines {
  const found = linesFound.get(built);
  if (found && sameCellPlaces(found.grid, grid)) return found.lines;
  const lines = wallLinesOf(grid, (cell) => {
    const held = built.get(cell);
    return held && (held.kind === 'wall' ? bundledNameOf(held.thing.look.model) : '');
  });
  linesFound.set(built, { grid, lines });
  return lines;
}

/**
 * The ways a wall reaches out of a cell, in degrees clockwise from east, from 0 up to 180, each with how many sides it
 * does so to.
 */
function waysOutOf(built: BuiltCells, grid: CellGrid, cell: number): ReadonlyMap<number, number> {
  const lines = wallLinesIn(built, grid);
  const [middle, at] = [cellCenterOf(grid, cell), lines.middleOf(cell)];
  const ways = new Map<number, number>();
  besideCell(grid, cell).forEach((beside) => {
    if (beside < 0 || !lines.joins(cell, beside)) return;
    const to = cellCenterOf(grid, beside);
    const side = { x: (middle.x + to.x) / 2, y: (middle.y + to.y) / 2 };
    const deg = Math.round((Math.atan2(side.y - at.y, side.x - at.x) * 180) / Math.PI);
    const way = ((deg % 180) + 180) % 180;
    ways.set(way, (ways.get(way) ?? 0) + 1);
  });
  return ways;
}

/**
 * Whether a wall runs straight on through a cell and no other meets it there, rather than turning a corner in it or
 * ending there.
 */
export function runsThrough(built: BuiltCells, grid: CellGrid, cell: number): boolean {
  const ways = [...waysOutOf(built, grid, cell).values()];
  return ways.length === 1 && ways[0] === 2;
}

/** The way a wall runs through a cell, in degrees clockwise from east, from 0 up to 180. */
export function wayThrough(built: BuiltCells, grid: CellGrid, cell: number): number {
  const [best] = [...waysOutOf(built, grid, cell)].sort(([a, one], [b, other]) => other - one || a - b);
  return best?.[0] ?? (isHexGrid(grid.type) && isFlatTopGrid(grid.type) ? 90 : 0);
}

/** How far a point is from the straight line through two others. */
function offLine(from: CellPoint, to: CellPoint, at: CellPoint): number {
  const long = Math.hypot(to.x - from.x, to.y - from.y);
  return long === 0 ? 0 : Math.abs((to.x - from.x) * (at.y - from.y) - (to.y - from.y) * (at.x - from.x)) / long;
}

/**
 * The cells a wall goes over from one cell to another, as near the straight way as may be and each side by side with
 * the one before it, so that it leaves no gap at a corner.
 */
export function wallPath(from: number, to: number, grid: CellGrid): number[] {
  const path = [from];
  const [start, end] = [cellCenterOf(grid, from), cellCenterOf(grid, to)];
  const farFromEnd = (cell: number) => {
    const at = cellCenterOf(grid, cell);
    return Math.hypot(end.x - at.x, end.y - at.y);
  };
  let cell = from;
  while (cell !== to) {
    const far = farFromEnd(cell);
    const nearer = besideCell(grid, cell).filter((one) => one >= 0 && farFromEnd(one) < far - 1e-6);
    if (nearer.length < 1) break;
    const strays = (one: number) => offLine(start, end, cellCenterOf(grid, one));
    cell = nearer.reduce((best, one) => {
      const by = strays(one) - strays(best);
      return by < -1e-6 || (Math.abs(by) <= 1e-6 && farFromEnd(one) < farFromEnd(best)) ? one : best;
    });
    path.push(cell);
  }
  return path;
}

/** The cells of a wall going from a cell the way most toward another, straight along a line of cells. */
export function wallStraight(from: number, to: number, grid: CellGrid): number[] {
  const [start, end] = [cellCenterOf(grid, from), cellCenterOf(grid, to)];
  const [dx, dy] = [end.x - start.x, end.y - start.y];
  // The way to each neighbour stands for the line of cells going on that way; one off the board stands for none.
  const ways = besideCell(grid, from)
    .filter((one) => one >= 0)
    .map((one) => {
      const at = cellCenterOf(grid, one);
      return { x: at.x - start.x, y: at.y - start.y };
    });
  const along = (way: CellPoint) => (dx * way.x + dy * way.y) / Math.hypot(way.x, way.y);
  if (from === to || ways.length < 1) return [from];
  const best = ways.reduce((held, way) => (along(way) > along(held) ? way : held));
  const steps = Math.round(along(best) / Math.hypot(best.x, best.y));
  const cells = Array.from({ length: Math.max(0, steps) + 1 }, (_, step) =>
    cellIndexAt(grid, start.x + best.x * step, start.y + best.y * step)
  );
  return cells.filter((cell) => cell >= 0);
}
