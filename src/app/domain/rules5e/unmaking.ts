import type { Battle, Beat, Fighter, Passage, StandingSpell } from '@axe/domain/rules5e/battle';
import { markAnew, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  feetBetween,
  footprintOf,
  GROUND,
  groundIs,
  hasLine,
  NEIGHBOURS,
  spaceOf,
} from '@axe/domain/rules5e/battle-ground';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { openPassage } from '@axe/domain/rules5e/passages';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { isOver } from '@axe/domain/rules5e/shells';

/** How many cells across is as much as is unmade of something larger: a cube of ten feet. */
const CUBE = 2;

/** What of the ground there is a thing that stands on it: a wall, bars, a door shut, or what is shut fast otherwise. */
const STANDS = GROUND.solid | GROUND.barred | GROUND.door | GROUND.sealed;

/** How long the way through what is unmade stays open, in rounds: for good. */
const FOR_GOOD = 1e9;

/**
 * What a spell that unmakes what it is aimed at takes away: what another spell left of force, whole or as much of it as
 * a cube holds; or as much of what stands on the ground, or of a wall that is no magic, which leaves a way through.
 */
export type Unmaking =
  | { readonly is: 'whole' | 'part'; readonly of: StandingSpell; readonly cells: readonly number[] }
  | { readonly is: 'ground'; readonly opens: Passage; readonly cells: readonly number[] };

/**
 * What a spell that unmakes things (see `Spell.unmakes`) would take away aimed at a cell, where it may be aimed there:
 * within its range, as high up as it hangs, with a clear line to the cell or to one beside it, that its caster sees but
 * for a creation of force, which nobody does. What is of force there goes before what the ground is.
 */
export function unmadeAt(battle: Battle, caster: Fighter, { range = 0 }: Spell, at: number): Unmaking | undefined {
  const { grid, cells } = battle.ground;
  if (at < 0 || at >= cells.length) return undefined;
  const force = forceAt(battle, at);
  const up = force?.of.wall?.up ?? force?.of.shell?.up ?? 0;
  if (feetBetween(grid, caster, { at, span: 1, up }) > range) return undefined;
  const mouth = beforeCell(battle, caster, { at, up }, force === undefined);
  if (mouth === undefined) return undefined;
  return force ?? groundAt(battle, at, mouth);
}

/**
 * The cell a thing on a cell, so many feet up over it, is aimed at from: that one, or one beside it, open, in line, and
 * seen where it has to be.
 */
function beforeCell(
  battle: Battle,
  caster: Fighter,
  { at, up }: { at: number; up: number },
  isSeen: boolean
): number | undefined {
  const { ground } = battle;
  const { cols } = ground.grid;
  const about = NEIGHBOURS.map(([across, down]) => ({ at: at + across + down * cols, across }));
  const beside = about.filter((one) => one.across === (one.at % cols) - (at % cols)).map((one) => one.at);
  return [at, ...beside]
    .filter((cell) => cell >= 0 && cell < ground.cells.length && !groundIs(ground, cell, STANDS))
    .find((cell) => {
      const spot = { at: cell, span: 1, ...(up > 0 ? { up } : {}) };
      return hasLine(ground, caster, spot, { spell: true }) && (!isSeen || canSeeAt(battle, caster, spot));
    });
}

/** What there is of force on a cell: a wall or what hovers there, all of it, or what shuts some of the board in. */
function forceAt(battle: Battle, at: number): Extract<Unmaking, { of: StandingSpell }> | undefined {
  const { grid } = battle.ground;
  for (const of of battle.standing) {
    const spell = spellLeft(battle.spellOf, of);
    if (!spell?.ofForce) continue;
    const { wall, shell } = of;
    const stands = wall ? wallStandsOn(wall) : of.at === undefined ? [] : [of.at];
    if (stands.includes(at)) return { is: 'whole', of, cells: stands };
    if (!shell || !isOver(grid.cols, shell, at)) continue;
    if (shell.span <= CUBE || spell.wall) return { is: 'whole', of, cells: spaceOf(grid, shell) };
    const left = (cell: number): boolean =>
      isOver(grid.cols, shell, cell) && isOnEdge(grid.cols, shell, cell) && shell.gaps?.includes(cell) !== true;
    const cells = cubeAt(battle, at, left);
    if (cells.length > 0) return { is: 'part', of, cells };
  }
  return undefined;
}

/** Whether a cell inside of a square of the board is one of those along the edge of it. */
function isOnEdge(cols: number, square: { at: number; span: number }, cell: number): boolean {
  const across = (cell % cols) - (square.at % cols);
  const down = Math.floor(cell / cols) - Math.floor(square.at / cols);
  return [across, down].some((one) => one === 0 || one === square.span - 1);
}

/**
 * What stands on the ground, or of the walls there that are no magic, is taken away about a cell, seen from another.
 */
function groundAt(battle: Battle, at: number, mouth: number): Extract<Unmaking, { is: 'ground' }> | undefined {
  const cells = cubeAt(battle, at, (cell) => thingAt(battle, cell) !== undefined);
  if (cells.length < 1) return undefined;
  const things = cells.map((cell) => thingAt(battle, cell));
  const walls = [...new Set(things.flatMap((one) => (one?.wall === undefined ? [] : [one.wall])))];
  return { is: 'ground', cells, opens: { mouth, cells, was: things.map((one) => one?.was ?? 0), walls } };
}

/**
 * What there is on a cell to be unmade that is no creation of force: the marks of the ground that stands there, or the
 * wall a spell raised out of something that is no magic; nothing where a way is open there already, or where something
 * of another spell stands.
 */
function thingAt({ ground, standing, spellOf }: Battle, cell: number): { was: number; wall?: number } | undefined {
  if (standing.some(({ passage }) => passage?.cells.includes(cell))) return undefined;
  const raised = standing.find(({ wall }) => wall && wallStandsOn(wall).includes(cell));
  if (raised?.wall) return spellLeft(spellOf, raised)?.wall?.plain ? { was: 0, wall: raised.wall.key } : undefined;
  if (standing.some(({ fills }) => fills && footprintOf(ground.grid, fills).includes(cell))) return undefined;
  const bits = ground.cells[cell];
  return (bits & STANDS) === 0 ? undefined : { was: bits & (STANDS | GROUND.opaque) };
}

/** Of the cubes that take in a cell something is unmade on, the cells of that which takes in the most of it. */
function cubeAt({ ground: { grid } }: Battle, at: number, isOf: (cell: number) => boolean): number[] {
  if (!isOf(at)) return [];
  const [col, row] = [at % grid.cols, Math.floor(at / grid.cols)];
  let best: number[] = [];
  for (let nth = 0; nth < CUBE * CUBE; nth++) {
    const [left, top] = [col - (nth % CUBE), row - Math.floor(nth / CUBE)];
    if (left < 0 || top < 0) continue;
    const cells = spaceOf(grid, { at: top * grid.cols + left, span: CUBE }).filter(isOf);
    if (cells.length > best.length) best = cells;
  }
  return best;
}

/**
 * Has a spell unmake what it is aimed at on a cell (see {@link unmadeAt}), leaving what is `left` of it: a creation of
 * force ends, or has a way open through it; and a way stays open for good through what stood on the ground, a door that
 * was in it standing open.
 */
export function unmake(battle: Battle, caster: Fighter, spell: Spell, left: StandingSpell, at: number): Beat[] {
  const aimed = unmadeAt(battle, caster, spell, at);
  if (!aimed) return [];
  const { cells } = aimed;
  const told = { is: 'unmade' as const, who: caster.id, cells: [...cells] };
  if (aimed.is === 'ground') {
    const doors = cells.filter((cell) => groundIs(battle.ground, cell, GROUND.door));
    openPassage(battle, { ...left, turns: FOR_GOOD, passage: aimed.opens });
    return [told, ...doors.map((cell): Beat => ({ is: 'open', who: caster.id, cell }))];
  }
  const { of } = aimed;
  if (aimed.is === 'whole' || !of.shell) {
    return [{ ...told, spell: of.spell }, ...endSpell(battle, of.from, of.spell, of)];
  }
  const were = { ...of, shell: { ...of.shell } };
  of.shell.gaps = [...(of.shell.gaps ?? []), ...cells];
  markAnew(battle, [were]);
  return [{ ...told, spell: of.spell, part: true }];
}
