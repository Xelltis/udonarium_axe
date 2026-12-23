import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { goesRound } from '@axe/domain/rules5e/wall-forms';
import { layWall, type WallLaid, type WallLay, type WallSide } from '@axe/domain/rules5e/walls';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What whoever raises a wall reckons by, as it would reckon anything else it does. */
export interface WallReckoning {
  /** Those it would have the wall be in the way of. */
  readonly foes: readonly Fighter[];
  /** What taking a creature out of the fight is worth. */
  readonly weightOf: (one: Fighter) => number;
  /**
   * What having a creature in the wall as it appears is worth, or cut by it: less than nothing for one to be spared.
   */
  readonly caught: (one: Fighter) => number;
  /** What having a creature in it later is worth so, or in what burns beside it. */
  readonly later: (one: Fighter) => number;
  /** What having a creature near a wall that blinds is worth so. */
  readonly blinded: (one: Fighter) => number;
  /** How many turns a creature is taken to need to break a section of the wall: endless for one that never does. */
  readonly breaksIn: (one: Fighter) => number;
}

/** A way of laying a wall, and what that is worth. */
export interface WallAim {
  readonly laid: WallLaid;
  readonly worth: number;
}

/** Somebody there, with the cells of its space. */
export interface Placed {
  readonly one: Fighter;
  readonly cells: readonly number[];
}

/** The ways a wall is thought of running: across, down, and either way aslant. */
export const COURSES: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** How many ways of laying a wall are looked at closely, the likeliest first. */
export const LOOKED_AT = 8;

/** Everybody there on the board, with the cells of the space of each. */
export function placedOn({ fighters, ground: { grid } }: Battle): Placed[] {
  return fighters.filter((one) => !one.dead && !one.gone).map((one) => ({ one, cells: footprintOf(grid, one) }));
}

/** The cell so many steps from another along a course, or -1 off the board. */
export function cellAlong(
  grid: CellGrid,
  from: number,
  [across, down]: readonly [number, number],
  steps: number
): number {
  const { cols } = grid;
  return cellIndexOf(grid, (from % cols) + across * steps, Math.floor(from / cols) + down * steps);
}

/** How many cells apart two cells are, by the longer of the ways across and down. */
export function cellsOff({ cols }: CellGrid, a: number, b: number): number {
  return Math.max(Math.abs((a % cols) - (b % cols)), Math.abs(Math.floor(a / cols) - Math.floor(b / cols)));
}

/**
 * The straight runs through any of some cells, as long as a wall of so many cells may be and open ground lets it, each
 * by the cells it goes over, and told apart by where it begins and ends.
 */
export function runsThrough(
  grid: CellGrid,
  through: Iterable<number>,
  most: number,
  isOpen: (cell: number) => boolean
): Map<number, number[]> {
  const found = new Map<number, number[]>();
  if (most < 1) return found;
  for (const cell of new Set(through)) {
    if (cell < 0 || !isOpen(cell)) continue;
    for (const course of COURSES) {
      const along = [...openAlong(grid, cell, course, -1, most, isOpen).reverse(), cell];
      along.push(...openAlong(grid, cell, course, 1, most, isOpen));
      const long = Math.min(most, along.length);
      for (let from = 0; from + long <= along.length; from++) {
        const key = along[from] * grid.cols * grid.rows + along[from + long - 1];
        if (!found.has(key)) found.set(key, along.slice(from, from + long));
      }
    }
  }
  return found;
}

/** The open cells next to a cell one way along a course, the nearest first, of a run of so many cells it is one of. */
function openAlong(
  grid: CellGrid,
  cell: number,
  course: readonly [number, number],
  way: 1 | -1,
  most: number,
  isOpen: (cell: number) => boolean
): number[] {
  const cells: number[] = [];
  while (cells.length + 1 < most) {
    const next = cellAlong(grid, cell, course, way * (cells.length + 1));
    if (next < 0 || !isOpen(next)) break;
    cells.push(next);
  }
  return cells;
}

/** The most cells a wall that runs along the ground goes over. */
export function mostCellsOf({ wall }: Spell): number {
  const feet = wall?.form === 'panels' ? (wall.panels ?? 1) * (wall.panel ?? 0) : (wall?.feet ?? 0);
  return Math.floor(feet / FEET_A_CELL);
}

const OTHER_SIDE: Partial<Readonly<Record<WallSide, WallSide>>> = { left: 'right', right: 'left' };

/**
 * A wall as it is laid, begun from its other end where its caster may not begin it at the first; or nothing, where it
 * may be laid neither way.
 */
export function laidEitherWay(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  laid: WallLaid
): { laid: WallLaid; lay: WallLay } | undefined {
  const lay = layWall(battle, caster, spell, laid);
  if (!lay.fault) return { laid, lay };
  if (goesRound(spell.wall?.form) || laid.points.length < 2 || (lay.fault !== 'far' && lay.fault !== 'unseen'))
    return undefined;
  const { side, points } = laid;
  const turned = { ...laid, points: [...points].reverse(), ...(side ? { side: OTHER_SIDE[side] ?? side } : {}) };
  const back = layWall(battle, caster, spell, turned);
  return back.fault ? undefined : { laid: turned, lay: back };
}

/** The likeliest of some ways of laying a wall that are worth anything, as many as are looked at closely. */
export function likeliest<T extends { readonly worth: number }>(ways: Iterable<T>): T[] {
  const best: T[] = [];
  for (const way of ways) {
    if (!(way.worth > 0)) continue;
    let at = best.length;
    while (at > 0 && best[at - 1].worth < way.worth) at--;
    if (at < LOOKED_AT) best.splice(at, 0, way);
    if (best.length > LOOKED_AT) best.pop();
  }
  return best;
}

/** The first of the likeliest ways of laying a wall that it may be laid. */
export function firstLaid(battle: Battle, caster: Fighter, spell: Spell, aims: Iterable<WallAim>): WallAim | undefined {
  for (const { laid, worth } of likeliest(aims)) {
    const found = laidEitherWay(battle, caster, spell, laid);
    if (found) return { laid: found.laid, worth };
  }
  return undefined;
}
