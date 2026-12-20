import type { EffectArea } from '@axe/domain/rules5e/rules-data';
import { CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** The feet a cell is across. */
export const FEET_A_CELL = 5;

/** What a cell of the ground is like. A cell may be several of these at once. */
export const GROUND = {
  /** Nobody stands on it or passes through it. */
  solid: 1,
  /** Nothing is seen through it. */
  opaque: 2,
  /** It takes twice as long to cross. */
  rough: 4,
  /** A drop or a fire nobody crosses but by flying. */
  gap: 8,
  /** Too dark to see into without darkvision. */
  dark: 16,
  /** Shut by bars, which sight and arrows go through: set along with {@link GROUND.solid}. */
  barred: 32,
  /** A shut door: opaque, and solid to whoever cannot open one. */
  door: 64,
} as const;

/** The board a fight takes place on: a grid of squares and what each of them is like. */
export interface BattleGround {
  grid: CellGrid;
  cells: Uint8Array;
}

/** A creature's place: the cell of its top left corner, and how many cells it is across. */
export interface Footing {
  at: number;
  span: number;
}

/** Ground of so many columns and rows with nothing on it. */
export function openGround(cols: number, rows: number, sizePx = 50): BattleGround {
  return { grid: { cols, rows, sizePx, type: 0 }, cells: new Uint8Array(cols * rows) };
}

/** Whether a cell is of a kind; a cell off the board is solid and opaque. */
export function groundIs(ground: BattleGround, cell: number, kind: number): boolean {
  if (cell < 0 || cell >= ground.cells.length) return (kind & (GROUND.solid | GROUND.opaque)) !== 0;
  return (ground.cells[cell] & kind) !== 0;
}

/** The cells a creature stands on, those off the board left out. */
export function footprintOf(grid: CellGrid, { at, span }: Footing): number[] {
  if (span === 1) return [at];
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  const cells: number[] = [];
  for (let down = 0; down < span; down++) {
    for (let across = 0; across < span; across++) {
      const cell = cellIndexOf(grid, col + across, row + down);
      if (cell >= 0) cells.push(cell);
    }
  }
  return cells;
}

/** How many cells apart two creatures stand, sideways and down; nothing where they overlap. */
function gapOf(grid: CellGrid, a: Footing, b: Footing): { across: number; down: number } {
  const aCol = a.at % grid.cols;
  const aRow = Math.floor(a.at / grid.cols);
  const bCol = b.at % grid.cols;
  const bRow = Math.floor(b.at / grid.cols);
  return {
    across: Math.max(0, bCol - (aCol + a.span - 1), aCol - (bCol + b.span - 1)),
    down: Math.max(0, bRow - (aRow + a.span - 1), aRow - (bRow + b.span - 1)),
  };
}

/** The feet between two creatures, a step across a corner counting as one along a side. */
export function feetBetween(grid: CellGrid, a: Footing, b: Footing): number {
  const { across, down } = gapOf(grid, a, b);
  return Math.max(across, down) * FEET_A_CELL;
}

/** Whether a creature of a size has room at a cell, walls and drops counted and other creatures not. */
export function hasRoom(ground: BattleGround, { at, span }: Footing, flies = false, opens = false): boolean {
  const { grid, cells } = ground;
  const stops = GROUND.solid | (flies ? 0 : GROUND.gap) | (opens ? 0 : GROUND.door);
  if (span === 1) return (cells[at] & stops) === 0;
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  if (col + span > grid.cols || row + span > grid.rows) return false;
  for (let down = 0; down < span; down++) {
    for (let across = 0; across < span; across++) {
      if ((cells[at + down * grid.cols + across] & stops) !== 0) return false;
    }
  }
  return true;
}

/** How a creature may get about. */
export interface Mover extends Footing {
  flies?: boolean;
  /** Whether rough ground is as quick to it as any. */
  sureFooted?: boolean;
  /** Whether it can open a door in its way. */
  opens?: boolean;
}

/** What is in the way of a mover, and what it would rather not do. */
export interface InTheWay {
  /** Cells nobody passes: those of an enemy. */
  shut?: ReadonlySet<number>;
  /** Cells somebody stands on that may be passed through but not stopped on. */
  taken?: ReadonlySet<number>;
  /** Cells somebody stands on that are as slow to pass through as rough ground. */
  slow?: ReadonlySet<number>;
  /** What else counts against a step from one cell to another, in feet; it costs no movement. */
  dread?: (from: number, to: number) => number;
}

/** Where a mover can get to: the feet it takes to reach each cell, and the cell it comes from. */
export interface Reach {
  feet: Float64Array;
  from: Int32Array;
  /** What was dreaded on the way to each cell, summed. */
  dread: Float64Array;
  /** Whether the mover may stop on a cell it can reach. */
  stops: (cell: number) => boolean;
}

const STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

/**
 * Every cell a mover can get to within so many feet, by the way that costs it least.
 *
 * A step is five feet whichever way it goes, and ten into rough ground. No step cuts the corner of
 * a wall. What is dreaded is weighed along with the feet when ways are compared, and left out of
 * the feet counted.
 */
export function reachOf(ground: BattleGround, mover: Mover, feet: number, way: InTheWay = {}): Reach {
  const { grid, cells } = ground;
  const count = cells.length;
  const spent = new Float64Array(count).fill(Infinity);
  const weight = new Float64Array(count).fill(Infinity);
  const dread = new Float64Array(count);
  const from = new Int32Array(count).fill(-1);
  const done = new Uint8Array(count);
  const queue = new CellQueue();
  const passable = (cell: number): boolean => hasRoom(ground, { at: cell, span: mover.span }, mover.flies, mover.opens);
  const footprint = (cell: number): number[] => footprintOf(grid, { at: cell, span: mover.span });
  const anyOf = (set: ReadonlySet<number> | undefined, cell: number): boolean =>
    set !== undefined && set.size > 0 && footprint(cell).some((one) => set.has(one));
  spent[mover.at] = 0;
  weight[mover.at] = 0;
  queue.push(mover.at, 0);
  for (let at = queue.pop(); at >= 0; at = queue.pop()) {
    if (done[at]) continue;
    done[at] = 1;
    const col = at % grid.cols;
    const row = Math.floor(at / grid.cols);
    for (const [dx, dy] of STEPS) {
      const next = cellIndexOf(grid, col + dx, row + dy);
      if (next < 0 || done[next] || !passable(next) || anyOf(way.shut, next)) continue;
      if (dx !== 0 && dy !== 0) {
        if (!passable(cellIndexOf(grid, col + dx, row)) || !passable(cellIndexOf(grid, col, row + dy))) continue;
      }
      const slow =
        (!mover.flies && !mover.sureFooted && footprint(next).some((one) => (cells[one] & GROUND.rough) !== 0)) ||
        anyOf(way.slow, next);
      const cost = spent[at] + (slow ? 2 : 1) * FEET_A_CELL;
      if (cost > feet) continue;
      const feared = way.dread?.(at, next) ?? 0;
      const heavy = weight[at] + (cost - spent[at]) + feared + (dx !== 0 && dy !== 0 ? 0.01 : 0);
      if (heavy >= weight[next]) continue;
      dread[next] = dread[at] + feared;
      weight[next] = heavy;
      spent[next] = cost;
      from[next] = at;
      queue.push(next, heavy);
    }
  }
  return { feet: spent, from, dread, stops: (cell) => spent[cell] < Infinity && !anyOf(way.taken, cell) };
}

/** The cells of the way to a cell, the first of them where the mover stands; empty for one out of reach. */
export function wayTo(reach: Reach, cell: number): number[] {
  if (cell < 0 || !(reach.feet[cell] < Infinity)) return [];
  const cells = [cell];
  for (let at = reach.from[cell]; at >= 0; at = reach.from[at]) cells.push(at);
  return cells.reverse();
}

/** A heap of cells, the least weight first. */
class CellQueue {
  private readonly cells: number[] = [];
  private readonly weights: number[] = [];

  push(cell: number, weight: number): void {
    const { cells, weights } = this;
    let at = cells.length;
    cells.push(cell);
    weights.push(weight);
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (weights[above] <= weight) break;
      cells[at] = cells[above];
      weights[at] = weights[above];
      at = above;
    }
    cells[at] = cell;
    weights[at] = weight;
  }

  pop(): number {
    const { cells, weights } = this;
    if (cells.length === 0) return -1;
    const first = cells[0];
    const cell = cells.pop() as number;
    const weight = weights.pop() as number;
    if (cells.length === 0) return first;
    let at = 0;
    for (;;) {
      let below = 2 * at + 1;
      if (below >= cells.length) break;
      if (below + 1 < cells.length && weights[below + 1] < weights[below]) below++;
      if (weights[below] >= weight) break;
      cells[at] = cells[below];
      weights[at] = weights[below];
      at = below;
    }
    cells[at] = cell;
    weights[at] = weight;
    return first;
  }
}

interface Spot {
  x: number;
  y: number;
}

/**
 * Whether a straight line between two points crosses a cell of a kind, the points given in cells.
 * The cells the points lie in are not counted.
 */
function crosses(ground: BattleGround, from: Spot, to: Spot, kind: number): boolean {
  const { grid } = ground;
  let col = Math.floor(from.x);
  let row = Math.floor(from.y);
  const lastCol = Math.floor(to.x);
  const lastRow = Math.floor(to.y);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const eachX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const eachY = dy === 0 ? Infinity : Math.abs(1 / dy);
  let nextX = dx === 0 ? Infinity : (stepX > 0 ? col + 1 - from.x : from.x - col) * eachX;
  let nextY = dy === 0 ? Infinity : (stepY > 0 ? row + 1 - from.y : from.y - row) * eachY;
  for (let left = grid.cols + grid.rows + 2; left > 0 && (col !== lastCol || row !== lastRow); left--) {
    if (Math.abs(nextX - nextY) < 1e-9) {
      const beside = groundIs(ground, cellIndexOf(grid, col + stepX, row), kind);
      if (beside && groundIs(ground, cellIndexOf(grid, col, row + stepY), kind)) return true;
      col += stepX;
      row += stepY;
      nextX += eachX;
      nextY += eachY;
    } else if (nextX < nextY) {
      col += stepX;
      nextX += eachX;
    } else {
      row += stepY;
      nextY += eachY;
    }
    if (col === lastCol && row === lastRow) return false;
    if (groundIs(ground, cellIndexOf(grid, col, row), kind)) return true;
  }
  return false;
}

const INSET = 0.08;

/** The corners of a creature's space, drawn in a little, and its middle first. */
function spotsOf(grid: CellGrid, { at, span }: Footing): Spot[] {
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  return [
    { x: col + span / 2, y: row + span / 2 },
    { x: col + INSET, y: row + INSET },
    { x: col + span - INSET, y: row + INSET },
    { x: col + INSET, y: row + span - INSET },
    { x: col + span - INSET, y: row + span - INSET },
  ];
}

/** The lines already drawn on a board, by the places they run between. */
const LINES = new WeakMap<Uint8Array, Map<number, boolean>>();

/**
 * Whether one creature has a clear line to another, past walls; other creatures are not in the way.
 *
 * Lines are kept for as long as the board is the same, which is why a door opened makes a new one.
 */
export function hasLine(ground: BattleGround, from: Footing, to: Footing): boolean {
  let lines = LINES.get(ground.cells);
  if (!lines) LINES.set(ground.cells, (lines = new Map()));
  const key = (from.at * 8 + from.span) * ground.cells.length * 8 + to.at * 8 + to.span;
  const known = lines.get(key);
  if (known !== undefined) return known;
  const clear = drawLine(ground, from, to);
  lines.set(key, clear);
  return clear;
}

function drawLine(ground: BattleGround, from: Footing, to: Footing): boolean {
  if (feetBetween(ground.grid, from, to) <= FEET_A_CELL && from.span === 1 && to.span === 1) {
    return !crosses(ground, spotsOf(ground.grid, from)[0], spotsOf(ground.grid, to)[0], GROUND.opaque);
  }
  const starts = spotsOf(ground.grid, from);
  const ends = spotsOf(ground.grid, to);
  return starts.some((start) => ends.some((end) => !crosses(ground, start, end, GROUND.opaque)));
}

/** Whether a creature stands between two others, on the line from the middle of the one to that of the other. */
export function standsBetween(grid: CellGrid, from: Footing, to: Footing, other: Footing): boolean {
  return lineMeets(grid, from, to, new Set(footprintOf(grid, other)));
}

/** Whether the line from the middle of one creature to that of another runs over any of some cells, past its ends. */
export function lineMeets(grid: CellGrid, from: Footing, to: Footing, cells: ReadonlySet<number>): boolean {
  const [start] = spotsOf(grid, from);
  const [end] = spotsOf(grid, to);
  const steps = Math.ceil(Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y)) * 4);
  for (let at = 1; at < steps; at++) {
    const col = Math.floor(start.x + ((end.x - start.x) * at) / steps);
    const row = Math.floor(start.y + ((end.y - start.y) * at) / steps);
    if (cells.has(cellIndexOf(grid, col, row))) return true;
  }
  return false;
}

/**
 * What is added to armour class and dexterity saves by what stands between two creatures: nothing,
 * 2 for half cover or 5 for three quarters. Lines are drawn from the best corner of the one to
 * every corner of the other; bars let a line through and count as three quarters.
 */
export function coverBetween(ground: BattleGround, from: Footing, to: Footing): 0 | 2 | 5 {
  if (feetBetween(ground.grid, from, to) <= FEET_A_CELL) return 0;
  const ends = spotsOf(ground.grid, to).slice(1);
  let best = 4;
  for (const start of spotsOf(ground.grid, from)) {
    let shut = 0;
    for (const end of ends) if (crosses(ground, start, end, GROUND.opaque)) shut++;
    if (shut < best) best = shut;
    if (best === 0) break;
  }
  if (best > 2) return 5;
  if (crosses(ground, spotsOf(ground.grid, from)[0], spotsOf(ground.grid, to)[0], GROUND.barred)) return 5;
  return best === 0 ? 0 : 2;
}

/**
 * The cells an effect covers, from a creature toward a cell.
 *
 * A sphere, and a cube thrown some way off, sit around the cell; a cone, a line and a cube that
 * starts from the creature are turned toward it; an emanation goes out from the creature on every
 * side. Cells behind a wall from where the effect starts are left out, but for an effect that spreads
 * around corners, which reaches them by going round.
 */
export function cellsOfArea(ground: BattleGround, area: EffectArea, from: Footing, aim: number): number[] {
  const { grid, cells } = ground;
  const fromCol = (from.at % grid.cols) + from.span / 2;
  const fromRow = Math.floor(from.at / grid.cols) + from.span / 2;
  const aimCol = (aim % grid.cols) + 0.5;
  const aimRow = Math.floor(aim / grid.cols) + 0.5;
  const size = area.size / FEET_A_CELL;
  const thrown = isThrownArea(area);
  const away = Math.hypot(aimCol - fromCol, aimRow - fromRow) || 1;
  const turn = { x: (aimCol - fromCol) / away, y: (aimRow - fromRow) / away };
  const edge = from.span / 2 / Math.max(Math.abs(turn.x), Math.abs(turn.y), 0.01);
  const start: Footing = thrown ? { at: aim, span: area.span ?? 1 } : from;
  const holds = insideOf(area, size, {
    from,
    grid,
    fromCol,
    fromRow,
    aimCol,
    aimRow,
    turn,
    edge,
    thrown,
  });
  const around = area.spreads ? spreadFrom(ground, start, Math.floor(size + 0.1)) : null;
  const reachCells = Math.ceil(size + from.span + 1);
  const midCol = Math.floor(thrown ? aimCol : fromCol);
  const midRow = Math.floor(thrown ? aimRow : fromRow);
  const found: number[] = [];
  for (let row = Math.max(0, midRow - reachCells); row <= Math.min(grid.rows - 1, midRow + reachCells); row++) {
    for (let col = Math.max(0, midCol - reachCells); col <= Math.min(grid.cols - 1, midCol + reachCells); col++) {
      const cell = row * grid.cols + col;
      if ((cells[cell] & GROUND.solid) !== 0 || !holds(col + 0.5, row + 0.5)) continue;
      if (cell === start.at || around?.has(cell) || hasLine(ground, start, { at: cell, span: 1 })) found.push(cell);
    }
  }
  return found;
}

/** Whether an area is put at a point away from whoever makes it, rather than going out from them. */
export function isThrownArea({ shape, range = 0 }: EffectArea): boolean {
  return shape === 'sphere' || shape === 'near' || (shape === 'cube' && range > 0);
}

/** The cells about a cell, along each side and across each corner. */
export const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/**
 * The cells open to a space within so many steps around corners, for an effect that spreads: a wall
 * or a shut door stops it, and it does not squeeze across a corner between two walls.
 */
function spreadFrom(ground: BattleGround, from: Footing, steps: number): ReadonlySet<number> {
  const { grid, cells } = ground;
  const shut = (col: number, row: number) => (cells[cellIndexOf(grid, col, row)] & (GROUND.solid | GROUND.door)) !== 0;
  let edge = footprintOf(grid, from).filter((cell) => !shut(cell % grid.cols, Math.floor(cell / grid.cols)));
  const reached = new Set(edge);
  for (let step = 0; step < steps && edge.length > 0; step++) {
    const next: number[] = [];
    for (const cell of edge) {
      const col = cell % grid.cols;
      const row = Math.floor(cell / grid.cols);
      for (const [dx, dy] of NEIGHBOURS) {
        const toCol = col + dx;
        const toRow = row + dy;
        if (toCol < 0 || toRow < 0 || toCol >= grid.cols || toRow >= grid.rows || shut(toCol, toRow)) continue;
        if (dx !== 0 && dy !== 0 && shut(toCol, row) && shut(col, toRow)) continue;
        const to = cellIndexOf(grid, toCol, toRow);
        if (reached.has(to)) continue;
        reached.add(to);
        next.push(to);
      }
    }
    edge = next;
  }
  return reached;
}

function insideOf(
  area: EffectArea,
  size: number,
  from: {
    from: Footing;
    grid: CellGrid;
    fromCol: number;
    fromRow: number;
    aimCol: number;
    aimRow: number;
    turn: Spot;
    edge: number;
    thrown: boolean;
  }
): (x: number, y: number) => boolean {
  const { fromCol, fromRow, aimCol, aimRow, turn, edge } = from;
  const half = from.from.span / 2;
  switch (area.shape) {
    case 'sphere':
      return (x, y) => Math.hypot(x - aimCol, y - aimRow) <= size + 0.1;
    case 'near': {
      const over = ((area.span ?? 1) - 1) / 2;
      return (x, y) => Math.max(Math.abs(x - aimCol - over), Math.abs(y - aimRow - over)) - over <= size + 0.1;
    }
    case 'emanation':
      return (x, y) => {
        const across = Math.max(0, Math.abs(x - fromCol) - half + 0.5);
        const down = Math.max(0, Math.abs(y - fromRow) - half + 0.5);
        if (across < 0.75 && down < 0.75) return false;
        return Math.hypot(across, down) <= size + 0.5;
      };
    case 'cone':
      return (x, y) => {
        const along = (x - fromCol) * turn.x + (y - fromRow) * turn.y - edge;
        const aside = Math.abs((x - fromCol) * turn.y - (y - fromRow) * turn.x);
        return along > 0 && along <= size + 0.1 && aside <= along / 2 + 0.3;
      };
    case 'line': {
      const wide = (area.width ?? FEET_A_CELL) / FEET_A_CELL / 2;
      return (x, y) => {
        const along = (x - fromCol) * turn.x + (y - fromRow) * turn.y - edge;
        const aside = Math.abs((x - fromCol) * turn.y - (y - fromRow) * turn.x);
        return along > 0 && along <= size + 0.1 && aside <= wide + 0.05;
      };
    }
    case 'cube': {
      if (from.thrown) return (x, y) => Math.max(Math.abs(x - aimCol), Math.abs(y - aimRow)) <= size / 2;
      const dx = Math.abs(turn.x) > 0.38 ? Math.sign(turn.x) : 0;
      const dy = Math.abs(turn.y) > 0.38 ? Math.sign(turn.y) : 0;
      const midX = fromCol + dx * (half + size / 2);
      const midY = fromRow + dy * (half + size / 2);
      return (x, y) => Math.abs(x - midX) <= size / 2 && Math.abs(y - midY) <= size / 2;
    }
  }
}
