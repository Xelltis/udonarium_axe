import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell } from '@axe/domain/rules5e/blows';
import { sectionsIn } from '@axe/domain/rules5e/wall-sections';
import { cellCenterOf, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** How many cells across a fissure is: ten feet. */
export const FISSURE_CELLS = 2;

/** How finely what lies along a slant is told apart, as parts of a cell. */
const PARTS = 1000;

/** The ways a fissure may run over the board: down it, across it, or along either slant of it. */
export type FissureRun = 'ns' | 'ew' | 'nwse' | 'nesw';

/** Where a fissure may open, by a name of its own, and the ground it opens in, from one of its ends to the other. */
export interface FissureLine {
  readonly id: string;
  readonly runs: FissureRun;
  readonly cells: readonly number[];
}

/**
 * Everywhere a fissure of a quake may open, ten feet wide all the way from one edge of its area to another: down the
 * board and across it, and along its slants as well by the newer rules, whose caster has it where it likes but under no
 * structure, unless the quake is over at once. By the older ones it runs to the opposite side, and may do so under
 * anything.
 */
export function fissureLines(battle: Battle, standing: StandingSpell, caster: Fighter): FissureLine[] {
  const { ground, edition } = battle;
  const spell = battle.spellOf(standing.spell);
  const area = spell && areaOfSpell(spell, standing.level);
  if (!area || standing.centre === undefined) return [];
  const cells = cellsOfArea(ground, area, caster, standing.centre, { walls: true });
  const straight = straightLines(ground.grid, cells);
  if (edition === '5.1') return straight;
  const isUnder = ({ cells }: FissureLine): boolean =>
    spell.quakes?.when !== 'once' && sectionsIn(battle, cells, false).length > 0;
  return [...straight, ...slantedLines(ground.grid, cells)].filter((one) => !isUnder(one));
}

/** Whether two fissures run side by side over some of the same ground, rather than across one another. */
export function isAlongside(one: FissureLine, other: FissureLine): boolean {
  if (one.runs !== other.runs) return false;
  const cells = new Set(one.cells);
  return other.cells.some((cell) => cells.has(cell));
}

/** The strips two cells wide that run down some cells and across them. */
function straightLines({ cols }: CellGrid, cells: readonly number[]): FissureLine[] {
  const strips = new Map<string, number[]>();
  const put = (key: string, cell: number): void => void strips.set(key, [...(strips.get(key) ?? []), cell]);
  for (const cell of cells) {
    const [col, row] = [cell % cols, Math.floor(cell / cols)];
    for (let back = 0; back < FISSURE_CELLS; back++) {
      put(`c${col - back}`, cell);
      put(`r${row - back}`, cell);
    }
  }
  return [...strips].flatMap(([id, strip]): FissureLine[] => {
    const isDown = id[0] === 'c';
    const from = Number(id.slice(1));
    const across = (cell: number): number => (isDown ? cell % cols : Math.floor(cell / cols));
    const along = (cell: number): number => (isDown ? Math.floor(cell / cols) : cell % cols);
    const sides = Array.from({ length: FISSURE_CELLS }, (_, nth) => from + nth);
    if (!sides.every((side) => strip.some((cell) => across(cell) === side))) return [];
    return [{ id, runs: isDown ? 'ns' : 'ew', cells: strip.sort((a, b) => along(a) - along(b) || a - b) }];
  });
}

/** The bands ten feet wide that run along the slants of the board over some cells: all within five feet of a line. */
function slantedLines(grid: CellGrid, cells: readonly number[]): FissureLine[] {
  const spots = cells.map((cell) => ({ cell, ...cellCenterOf(grid, cell) }));
  const part = (feet: number): number => Math.round((feet / (Math.SQRT2 * grid.sizePx)) * PARTS);
  return ([-1, 1] as const).flatMap((slant): FissureLine[] => {
    const placed = spots.map(({ cell, x, y }) => ({ cell, off: part(x + slant * y), along: part(x - slant * y) }));
    return [...new Set(placed.map(({ off }) => off))].flatMap((middle): FissureLine[] => {
      const band = placed.filter(({ off }) => Math.abs(off - middle) < PARTS - 1);
      if (!band.some(({ off }) => off < middle - 1) || !band.some(({ off }) => off > middle + 1)) return [];
      const inTurn = band.sort((a, b) => a.along - b.along || a.off - b.off).map(({ cell }) => cell);
      return [{ id: `${slant < 0 ? 'd' : 'u'}${middle}`, runs: slant < 0 ? 'nwse' : 'nesw', cells: inTurn }];
    });
  });
}
