import { pointOffStage } from '@axe/domain/tabletop/cast-place/stage-ground';

/** A piece waiting on a bench: how many cells across it is, and where its corner is on the bench, in pixels. */
export interface BenchedPiece {
  readonly id: string;
  readonly size: number;
  readonly x: number;
  readonly y: number;
}

/** Where a piece on a bench goes: its corner on the bench, in pixels. */
export interface BenchSpot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/** The pieces of a bench in their rows, and how many rows they fill. */
export interface BenchLayout {
  readonly spots: readonly BenchSpot[];
  readonly rows: number;
}

/** A piece in a cell of the bench, the cell its top left corner is in. */
interface Seat {
  readonly piece: BenchedPiece;
  readonly col: number;
  readonly row: number;
}

/** How many times over the pieces are put in their rows before they are taken to stand as they will. */
const MOST_PASSES = 6;

/**
 * Where each piece on a bench stands: in rows from the top left, one cell to a piece and as many cells
 * across and down as it is large, each in the first room there is for it. A piece smaller than a cell
 * stands in the middle of one, and one wider than the bench hangs over its right edge.
 *
 * They go in the order they stand in, by row and then along it, so a piece put down between two others
 * is taken in between them and a gap one left is closed. Laid out again where they were put, they stay
 * where they are. Those in `staying`, as whoever lays them out may not move, keep the cells they are in,
 * and the rest go round them.
 */
export function benchLayout(
  pieces: readonly BenchedPiece[],
  widthCells: number,
  cellPx: number,
  staying: readonly BenchedPiece[] = []
): BenchLayout {
  if (!(cellPx > 0)) return { spots: [], rows: 0 };
  const width = Math.max(1, Math.floor(widthCells));
  const held = staying.map((piece) => seatHeldBy(piece, cellPx));
  let order = inRowOrder(pieces.map((piece) => ({ piece, ...cellOf(piece, cellPx) })));
  let seats = seated(order, width, held);
  for (let pass = 1; pass < MOST_PASSES; pass++) {
    const next = inRowOrder(seats);
    if (next.every((piece, index) => piece === order[index])) break;
    order = next;
    seats = seated(order, width, held);
  }
  const spots = seats.map(({ piece, col, row }) => {
    const middling = ((cellsAcross(piece) - Math.max(0, piece.size)) * cellPx) / 2;
    return { id: piece.id, x: col * cellPx + middling, y: row * cellPx + middling };
  });
  return { spots, rows: Math.max(0, ...[...held, ...seats].map(({ piece, row }) => row + cellsAcross(piece))) };
}

/** How many cells a piece takes across and down, one at the least. */
function cellsAcross(piece: BenchedPiece): number {
  return Math.max(1, Math.ceil(Number.isFinite(piece.size) ? piece.size : 1));
}

/** The cell a piece put down where it is would start in, the nearest one to its own corner. */
function cellOf(piece: BenchedPiece, cellPx: number): { col: number; row: number } {
  const middling = ((cellsAcross(piece) - Math.max(0, piece.size)) * cellPx) / 2;
  return { col: (piece.x - middling) / cellPx, row: Math.max(0, Math.round((piece.y - middling) / cellPx)) };
}

/** The seat of a piece that stays where it is, the cell nearest it. */
function seatHeldBy(piece: BenchedPiece, cellPx: number): Seat {
  const { col, row } = cellOf(piece, cellPx);
  return { piece, col: Math.max(0, Math.round(col)), row };
}

function inRowOrder(seats: readonly Seat[]): BenchedPiece[] {
  return [...seats].sort((a, b) => a.row - b.row || a.col - b.col).map(({ piece }) => piece);
}

function seated(pieces: readonly BenchedPiece[], width: number, held: readonly Seat[]): Seat[] {
  const taken = new Set(held.flatMap(({ piece, col, row }) => coveredBy(col, row, cellsAcross(piece))));
  return pieces.map((piece) => {
    const cells = cellsAcross(piece);
    const lastCol = Math.max(0, width - cells);
    for (let row = 0; ; row++) {
      for (let col = 0; col <= lastCol; col++) {
        const covered = coveredBy(col, row, cells);
        if (covered.some((cell) => taken.has(cell))) continue;
        for (const cell of covered) taken.add(cell);
        return { piece, col, row };
      }
    }
  });
}

function coveredBy(col: number, row: number, cells: number): string[] {
  const covered: string[] = [];
  for (let down = 0; down < cells; down++) {
    for (let across = 0; across < cells; across++) covered.push(`${col + across}:${row + down}`);
  }
  return covered;
}

/** How a bench deepened away from the table stands: its depth in cells, and where its corner is kept. */
export interface DeepenedBench {
  readonly height: number;
  readonly x: number;
  readonly y: number;
}

/**
 * A bench made `height` cells deep with its first row left where it lies, so that it grows away from
 * the table rather than over it: a board turns about the middle of its foot, which moves as it
 * deepens, so a turned one has its corner moved to make up for it.
 */
export function deepenedBench(
  bench: { readonly height: number; readonly rotate: number; readonly location: { x: number; y: number } },
  height: number,
  cellPx: number
): DeepenedBench {
  const turn = (bench.rotate * Math.PI) / 180;
  const shallower = (bench.height - height) * cellPx;
  return {
    height,
    x: bench.location.x + shallower * Math.sin(turn),
    y: bench.location.y + shallower * (1 - Math.cos(turn)),
  };
}

/** A bench as which others stand behind it is read: how large it is, how it is turned and where its corner is kept. */
export interface BenchGround {
  readonly identifier: string;
  readonly width: number;
  readonly height: number;
  readonly rotate: number;
  readonly location: { readonly x: number; readonly y: number };
}

/** How far behind a bench, in cells, another is taken to have been set out behind it. */
const CLOSE_BEHIND = 1.5;

/**
 * The benches standing close behind a bench, away from the table, and those close behind them in turn,
 * so that they can be moved along as it deepens over them or draws back from them: those turned as it is
 * whose first row starts within a cell and a half of where its last one ends, and which lie behind some of it.
 */
export function benchesBehind<B extends BenchGround>(bench: BenchGround, others: readonly B[], cellPx: number): B[] {
  const behind: B[] = [];
  const followed = new Set([bench.identifier]);
  const queue: BenchGround[] = [bench];
  for (let front = queue.shift(); front; front = queue.shift()) {
    for (const other of others) {
      if (followed.has(other.identifier) || !isCloseBehind(front, other, cellPx)) continue;
      followed.add(other.identifier);
      behind.push(other);
      queue.push(other);
    }
  }
  return behind;
}

function isCloseBehind(front: BenchGround, other: BenchGround, cellPx: number): boolean {
  if ((other.rotate - front.rotate) % 360 !== 0) return false;
  const turn = (front.rotate * Math.PI) / 180;
  const first = cornerOf(front, cellPx);
  const second = cornerOf(other, cellPx);
  const [dx, dy] = [second.x - first.x, second.y - first.y];
  const across = dx * Math.cos(turn) + dy * Math.sin(turn);
  const down = dy * Math.cos(turn) - dx * Math.sin(turn);
  const gap = down - front.height * cellPx;
  return (
    gap > -cellPx / 2 &&
    gap <= CLOSE_BEHIND * cellPx &&
    across < front.width * cellPx &&
    across + other.width * cellPx > 0
  );
}

/** Where the first row of a bench starts on the floor, which is not where its corner is kept once it is turned. */
function cornerOf(bench: BenchGround, cellPx: number): { x: number; y: number } {
  const { width, height, rotate, location } = bench;
  return pointOffStage({ width, height, rotate, posZ: 0, location }, { x: 0, y: 0 }, cellPx);
}
