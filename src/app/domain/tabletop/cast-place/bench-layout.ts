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
 * where they are.
 */
export function benchLayout(pieces: readonly BenchedPiece[], widthCells: number, cellPx: number): BenchLayout {
  if (!(cellPx > 0) || pieces.length < 1) return { spots: [], rows: 0 };
  const width = Math.max(1, Math.floor(widthCells));
  let order = inRowOrder(pieces.map((piece) => ({ piece, ...cellOf(piece, cellPx) })));
  let seats = seated(order, width);
  for (let pass = 1; pass < MOST_PASSES; pass++) {
    const next = inRowOrder(seats);
    if (next.every((piece, index) => piece === order[index])) break;
    order = next;
    seats = seated(order, width);
  }
  const spots = seats.map(({ piece, col, row }) => {
    const middling = ((cellsAcross(piece) - Math.max(0, piece.size)) * cellPx) / 2;
    return { id: piece.id, x: col * cellPx + middling, y: row * cellPx + middling };
  });
  return { spots, rows: Math.max(...seats.map(({ piece, row }) => row + cellsAcross(piece))) };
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

function inRowOrder(seats: readonly Seat[]): BenchedPiece[] {
  return [...seats].sort((a, b) => a.row - b.row || a.col - b.col).map(({ piece }) => piece);
}

function seated(pieces: readonly BenchedPiece[], width: number): Seat[] {
  const taken = new Set<string>();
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
