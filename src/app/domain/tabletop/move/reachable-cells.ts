import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import {
  allowsDiagonal,
  countsDiagonals,
  DEFAULT_DIAGONAL_MOVE,
  diagonalCost,
  DiagonalMove,
} from '@axe/domain/tabletop/move/diagonal-move';
import { forEachMoveNeighbour } from '@axe/domain/tabletop/move/move-neighbours';
import { goingOn, type WalkLevels } from '@axe/domain/tabletop/move/walk-levels';

export const DEFAULT_REACH_BUDGET = 4000;

export interface ReachOptions {
  /** How many cells may be looked at before the search gives up on a heavy table. */
  budget?: number;
  /** How a step across a corner is counted. A hex board has no corners to cut. */
  diagonals?: DiagonalMove;
  /**
   * What entering a cell costs, in steps. One by default, and Infinity for one nobody enters.
   *
   * The cell stepped off is given as well, since a table may charge for the step rather than
   * for the ground: what it costs to break out of a fight is owed by the step that leaves it,
   * not by every cell beyond.
   */
  costOf?: (index: number, from: number) => number;
  /** Whether entering a cell ends the walk there: it is reached, and nothing beyond it is. */
  stopsAt?: (index: number) => boolean;
  /**
   * Whether a walk may end on a cell, where some ground is crossed rather than stood on.
   *
   * A cell it may not end on is still walked through, and everything beyond it is reached as
   * usual; it is only left out of the answer. Ground held by somebody else is the whole of what
   * this is for: a piece squeezes past its own side without taking the place they stand in.
   */
  restsAt?: (index: number) => boolean;
  /**
   * How many corners have been cut before this search sets out.
   *
   * A move settled a leg at a time is one move, so a table that counts corners by turns goes
   * on counting from where the last leg left off rather than starting the reckoning again.
   */
  cornersCut?: number;
  /** The levels the board is walked on, where something hangs over it to be walked over and under; a board of one otherwise. */
  levels?: WalkLevels;
  /** Told of every cell the walk may end on, with the level of it that it comes to it on; of one more than once, where both. */
  reachedOn?: (index: number, level: number) => void;
  /** The level of its goal a way is to end on; either will do where none is told. */
  endsOn?: number;
}

/**
 * The places a search goes over: the cell stood on, the level of it, and how many corners have been cut to get there,
 * told as one number.
 *
 * Only the count's parity is kept, and only where the table counts corners by turns, and a level only
 * where the board has more than one. Everywhere else the cell alone says everything about what a step
 * from it will cost, and the search is the plain one over cells.
 */
export class SearchPlaces {
  /** How many places each cell has. */
  readonly width: number;
  private readonly cuts: number;
  private readonly levels: WalkLevels | undefined;

  constructor(diagonals: DiagonalMove, levels: WalkLevels | undefined) {
    this.cuts = countsDiagonals(diagonals) ? 2 : 1;
    this.levels = levels && levels.count > 1 ? levels : undefined;
    this.width = this.cuts * (this.levels?.count ?? 1);
  }

  /** The place a search sets out from. */
  startOn(cell: number, cut: number): number {
    return cell * this.width + (this.levels?.start ?? 0) * this.cuts + cut;
  }

  cellOf(place: number): number {
    return Math.floor(place / this.width);
  }

  levelOf(place: number): number {
    return Math.floor((place % this.width) / this.cuts);
  }

  cutOf(place: number): number {
    return place % this.cuts;
  }

  /** The place a step onto a neighbour comes to, or -1 where the levels leave none. */
  step(place: number, neighbour: number, acrossCorner: boolean): number {
    const cut = this.cutOf(place);
    const next = acrossCorner && this.cuts > 1 ? (cut + 1) % 2 : cut;
    if (!this.levels) return neighbour * this.width + next;
    const onto = this.levels.onto(neighbour, this.cellOf(place), this.levelOf(place));
    return onto < 0 ? -1 : neighbour * this.width + onto * this.cuts + next;
  }
}

/** Where in the count of corners a search sets out, which is nowhere unless corners are counted. */
export function startingCut(diagonals: DiagonalMove, cornersCut: number | undefined): number {
  return countsDiagonals(diagonals) ? Math.abs(Math.trunc(cornersCut ?? 0)) % 2 : 0;
}

/**
 * How far a piece walks, counted in steps rather than in cells.
 *
 * Ground of its own price is what tells this from a plain breadth-first walk: a cell may cost
 * two steps to enter, or a hundred, and the cheapest way to it is wanted rather than the one
 * with the fewest cells in it.
 *
 * What a corner costs may depend on how many have been cut already, so a cell is not settled
 * once but once per count of corners behind it. A way that spends a dearer corner early can
 * still be the cheapest way onward, and dropping it as "already seen" would answer a piece with
 * a reach it does not have.
 *
 * Ground the piece may cross without standing on it is walked through and left out of the
 * answer, so a reach that runs past somebody reaches what lies beyond them rather than the
 * place they hold.
 */
export function reachableCells(
  grid: CellGrid,
  start: number,
  cells: number,
  isBlocked: (index: number) => boolean,
  options: ReachOptions = {}
): CellBits {
  const budget = options.budget ?? DEFAULT_REACH_BUDGET;
  const diagonals = options.diagonals ?? DEFAULT_DIAGONAL_MOVE;
  const going = goingOn({ isBlocked, ...options }, options.levels);
  const total = cellCount(grid);
  const reached = new CellBits(total);
  if (start < 0 || start >= total || cells < 1 || budget < 1) return reached;

  const places = new SearchPlaces(diagonals, options.levels);
  const from = places.startOn(start, startingCut(diagonals, options.cornersCut));
  const cheapest = new Float64Array(total * places.width).fill(Number.POSITIVE_INFINITY);
  const settled = new CellBits(total * places.width);
  const byStep = new Map<number, number[]>([[0, [from]]]);
  cheapest[from] = 0;
  let spent = 0;

  for (let step = 0; step <= cells; step++) {
    const walking = byStep.get(step);
    if (!walking) continue;
    byStep.delete(step);
    for (const state of walking) {
      if (settled.get(state) || cheapest[state] < step) continue;
      settled.set(state);
      const cell = places.cellOf(state);
      const cut = places.cutOf(state);
      // The cell it started from is not ground it walked to, and is not counted against the
      // budget either: what the budget bounds is how much ground the answer may hold.
      const level = places.levelOf(state);
      const rests = going.restsAt(cell, level);
      if (rests || cell === start) options.reachedOn?.(cell, level);
      if (cell !== start) {
        if (rests) reached.set(cell);
        if (++spent >= budget) return reached;
        if (going.stopsAt(cell, level)) continue;
      }
      forEachMoveNeighbour(
        grid,
        cell,
        (neighbour, acrossCorner) => {
          const next = places.step(state, neighbour, acrossCorner);
          if (next < 0) return;
          const ground = going.costOf(neighbour, cell, places.levelOf(next));
          if (!Number.isFinite(ground)) return;
          const corner = acrossCorner ? diagonalCost(diagonals, cut) : 1;
          if (!Number.isFinite(corner)) return;
          const walked = step + Math.max(1, Math.ceil(ground)) * corner;
          if (walked > cells) return;
          if (settled.get(next) || cheapest[next] <= walked) return;
          cheapest[next] = walked;
          const queue = byStep.get(walked);
          if (queue) queue.push(next);
          else byStep.set(walked, [next]);
        },
        allowsDiagonal(diagonals)
      );
    }
  }
  return reached;
}

/** How many cells are marked in a set of cells. */
export function countCells(bits: CellBits): number {
  let found = 0;
  for (let index = 0; index < bits.count; index++) {
    if (bits.get(index)) found++;
  }
  return found;
}
