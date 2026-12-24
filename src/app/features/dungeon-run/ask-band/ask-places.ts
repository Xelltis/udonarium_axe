import type { AskOption } from '@axe/domain/rules5e/asking';
import { FEET_A_CELL, feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import type { FissureRun } from '@axe/domain/rules5e/fissure-lines';
import { cellCenterOf, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** The eight ways out of a place, clockwise from the right of the board, which is its east. */
const WAYS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const;
export type WayOut = (typeof WAYS)[number];

/** A place on the board somebody may pick, told of by which way it lies from them and how far. */
export interface AskPlace {
  readonly id: string;
  readonly cell: number;
  readonly toward: WayOut;
  readonly feet: number;
  /** The way it runs over the board from there, where it is a line across it. */
  readonly runs?: FissureRun;
}

/** A line across the board somebody may pick, by the cells of it from one end to the other. */
export interface AskLine {
  readonly id: string;
  readonly cells: readonly number[];
}

/**
 * The places there are to pick among what somebody may do, from where they stand, in the order they are given: each as
 * many cells across as what goes there is, which is the asked one itself where nothing else is told of.
 */
export function placesOf(
  grid: CellGrid,
  from: Footing,
  options: readonly AskOption[],
  span: number = from.span
): AskPlace[] {
  return options.flatMap(({ id, cell, runs }): AskPlace[] => {
    if (cell === undefined) return [];
    const [a, b] = [cellCenterOf(grid, from.at), cellCenterOf(grid, cell)];
    const eighth = Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 4) / Math.PI);
    const feet = Math.max(FEET_A_CELL, feetBetween(grid, from, { at: cell, span }));
    return [{ id, cell, toward: WAYS[(eighth + WAYS.length) % WAYS.length], feet, ...(runs ? { runs } : {}) }];
  });
}

/**
 * The first of some places each way, which is the nearest where they are given so, or the first of some lines of each
 * way they run: few enough to be told of in words.
 */
export function firstEachWay(places: readonly AskPlace[]): AskPlace[] {
  const seen = new Set<WayOut | FissureRun>();
  return places.filter(({ toward, runs = toward }) => !seen.has(runs) && seen.add(runs));
}

/** The line over a cell one of whose ends is the nearest to a point of the table, or null where none is over it. */
export function lineAt(
  grid: CellGrid,
  lines: readonly AskLine[],
  cell: number,
  { x, y }: { readonly x: number; readonly y: number }
): AskLine | null {
  const offOf = (ends: readonly number[]): number => {
    const spots = ends.map((end) => cellCenterOf(grid, end));
    const mean = (of: 'x' | 'y'): number => spots.reduce((sum, spot) => sum + spot[of], 0) / spots.length;
    return Math.hypot(mean('x') - x, mean('y') - y);
  };
  const nearest = ({ cells }: AskLine): number => Math.min(offOf(cells.slice(0, 2)), offOf(cells.slice(-2)));
  const over = lines.filter(({ cells }) => cells.includes(cell));
  return over.length < 1 ? null : over.reduce((best, one) => (nearest(one) < nearest(best) ? one : best));
}
