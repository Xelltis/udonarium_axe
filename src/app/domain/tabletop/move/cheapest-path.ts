import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { allowsDiagonal, DEFAULT_DIAGONAL_MOVE, diagonalCost } from '@axe/domain/tabletop/move/diagonal-move';
import { forEachMoveNeighbour } from '@axe/domain/tabletop/move/move-neighbours';
import {
  DEFAULT_REACH_BUDGET,
  ReachOptions,
  SearchPlaces,
  startingCut,
} from '@axe/domain/tabletop/move/reachable-cells';
import { goingOn } from '@axe/domain/tabletop/move/walk-levels';

/**
 * The cheapest way from one cell to another, cell by cell, or nothing where there is none.
 *
 * The reach says where a piece may end up; this says how it would get there, which is what a
 * route has to be drawn from. Ground is settled a price at a time, so the first way settled to
 * a place is the cheapest there is.
 *
 * A place is a cell, the level of it where the board has more than one, and, where the table counts
 * corners by turns, the count of corners cut on the way to it: the same cell reached with a corner in hand is a different place to walk on
 * from, and the cheaper of the two is not always the one that leads on cheapest.
 *
 * Ground the piece only crosses is no destination: a way asked for one of those cells is no way
 * at all, though a way to somewhere beyond it may run straight over it.
 *
 * The way includes the cell it starts on, so a way that goes nowhere is one cell long.
 */
export function cheapestPath(
  grid: CellGrid,
  start: number,
  goal: number,
  cells: number,
  isBlocked: (index: number) => boolean,
  options: ReachOptions = {}
): number[] | null {
  const budget = options.budget ?? DEFAULT_REACH_BUDGET;
  const diagonals = options.diagonals ?? DEFAULT_DIAGONAL_MOVE;
  const { endsOn } = options;
  const going = goingOn({ isBlocked, ...options }, options.levels);
  const total = cellCount(grid);
  if (start < 0 || start >= total || goal < 0 || goal >= total || budget < 1) return null;
  if (start === goal && (endsOn === undefined || endsOn === (options.levels?.start ?? 0))) return [start];
  if (cells < 1) return null;

  const places = new SearchPlaces(diagonals, options.levels);
  const from = places.startOn(start, startingCut(diagonals, options.cornersCut));
  const cheapest = new Float64Array(total * places.width).fill(Number.POSITIVE_INFINITY);
  const settled = new CellBits(total * places.width);
  const cameFrom = new Map<number, number>();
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
      const level = places.levelOf(state);
      if (cell === goal && state !== from && (endsOn === undefined || endsOn === level)) {
        return going.restsAt(cell, level) ? traceBack(cameFrom, from, state, places) : null;
      }
      if (cell !== start) {
        if (++spent >= budget) return null;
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
          cameFrom.set(next, state);
          const queue = byStep.get(walked);
          if (queue) queue.push(next);
          else byStep.set(walked, [next]);
        },
        allowsDiagonal(diagonals)
      );
    }
  }
  return null;
}

function traceBack(cameFrom: ReadonlyMap<number, number>, start: number, goal: number, places: SearchPlaces): number[] {
  const way = [places.cellOf(goal)];
  let held = goal;
  while (held !== start) {
    const previous = cameFrom.get(held);
    if (previous === undefined) return [];
    held = previous;
    way.push(places.cellOf(held));
  }
  return way.reverse();
}
