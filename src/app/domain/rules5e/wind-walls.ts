import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { boonsOf, flies, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import { crowBetween, type Footing, footprintOf, lineMeets } from '@axe/domain/rules5e/battle-ground';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { shiftOf } from '@axe/domain/rules5e/own-shapes';
import type { AttackAction, CreatureSize } from '@axe/domain/rules5e/rules-data';

/** The largest a flier may be for a wall of wind to keep it from passing through. */
const LIGHT: CreatureSize = 'small';

/** The kinds of harm a projectile deals by striking, as an arrow, a stone or a thorn does. */
const STRIKING: readonly unknown[] = ['bludgeoning', 'piercing', 'slashing'];

/** How a book tells of what a creature breathes out that is a gas. */
const OF_GAS = /\bgas(es)?\b/i;

/** Whether what a spell left is a wall of strong wind (see `Spell.wind`). */
export function isWindWall(battle: Battle, standing: StandingSpell): boolean {
  return standing.wall !== undefined && spellLeft(battle.spellOf, standing)?.wind === true;
}

/** The cells the walls of wind stand on, by how many feet up each wall goes. */
function windsStanding(battle: Battle): { cells: ReadonlySet<number>; high: number }[] {
  return battle.standing.flatMap((one) =>
    one.wall && isWindWall(battle, one) ? [{ cells: new Set(wallStandsOn(one.wall)), high: one.wall.high }] : []
  );
}

/** Whether somebody is a cloud of mist or of vapour, by a spell or by a shape of its own. */
function isGaseous(fighter: Fighter): boolean {
  return shiftOf(fighter) === 'mist' || boonsOf(fighter).some(({ bodiless, wisp }) => bodiless || wisp !== undefined);
}

/** Whether somebody is one that no wall of wind lets through: a small flier, or one in the form of a gas. */
export function isKeptByWind(fighter: Fighter): boolean {
  return isGaseous(fighter) || (isNoLarger(fighter, LIGHT) && flies(fighter));
}

/**
 * Whether a flier goes on through what a spell left, that being a wall of wind which does not keep it out, or one it is
 * in, so that it need not go over it.
 */
export function fliesThroughWind(battle: Battle, fighter: Fighter, standing: StandingSpell): boolean {
  if (!isWindWall(battle, standing)) return false;
  const cells = new Set(standing.wall && wallStandsOn(standing.wall));
  return !isKeptByWind(fighter) || footprintOf(battle.ground.grid, fighter).some((cell) => cells.has(cell));
}

/** Whether a step somebody is carried along has it come up against a wall of wind it does not pass through. */
export function windBars(battle: Battle, fighter: Fighter): (from: number, to: number) => boolean {
  const winds = isKeptByWind(fighter) ? windsStanding(battle) : [];
  const { span } = fighter;
  const isIn = (cells: ReadonlySet<number>, at: number): boolean =>
    footprintOf(battle.ground.grid, { at, span }).some((cell) => cells.has(cell));
  return (from, to) => winds.some(({ cells }) => !isIn(cells, from) && isIn(cells, to));
}

/**
 * Whether a wall of wind stands on the straight line from one space to another, no lower than that line goes there: one
 * that either is in the wind of is no wall between them, where that is `past` it alone.
 */
function isBehindWind(battle: Battle, from: Footing, to: Footing, past = false): boolean {
  const { grid } = battle.ground;
  const isIn = ({ cells }: { cells: ReadonlySet<number> }): boolean =>
    [from, to].some((one) => footprintOf(grid, one).some((cell) => cells.has(cell)));
  const [low, high] = [from.up ?? 0, to.up ?? 0];
  const whole = crowBetween(grid, from, to) || 1;
  const winds = windsStanding(battle).filter((wind) => !past || !isIn(wind));
  return winds.some((wind) =>
    [...wind.cells].some((cell) => {
      if (!lineMeets(grid, from, to, new Set([cell]))) return false;
      const share = Math.min(1, crowBetween(grid, from, { at: cell, span: 1 }) / whole);
      return low + (high - low) * share < wind.high;
    })
  );
}

/**
 * Whether what an attack looses is of the ordinary kind a wall of wind turns aside: an arrow, a bolt, a stone from a
 * sling, a weapon thrown, or whatever else strikes of itself, but no spell, no ray, and no boulder nor the like that
 * something large hurls.
 */
function isOrdinary(attacker: Fighter, action: AttackAction): boolean {
  if (action.spell) return false;
  const [first] = action.hit?.damage ?? [];
  if (action.plus !== undefined || action.pouch || action.gear !== undefined) return true;
  const isHurled = first?.type === 'bludgeoning' && !isNoLarger(attacker, 'medium');
  return !isHurled && (action.weapon === true || STRIKING.includes(first?.type));
}

/** Whether a shot somebody looses at another is turned aside by a wall of wind that one is behind, and surely misses. */
export function isTurnedByWind(battle: Battle, attacker: Fighter, target: Footing, action: AttackAction): boolean {
  return isOrdinary(attacker, action) && isBehindWind(battle, attacker, target, true);
}

/**
 * Whether a wall of wind keeps from somebody what a creature does to it: a gas that is breathed out, or a small thing
 * thrown.
 */
export function isKeptBackByWind(
  battle: Battle,
  source: Fighter,
  target: Fighter,
  { text = '', pouch }: { readonly text?: string; readonly pouch?: boolean }
): boolean {
  return (pouch === true || OF_GAS.test(text)) && isBehindWind(battle, source, target);
}

/**
 * The cells a gas that spreads from one of them lies on, the walls of wind about it keeping it off their own and off
 * those it could come to only through them.
 */
export function gasKeptIn(battle: Battle, cells: ReadonlySet<number>, centre: number): ReadonlySet<number> {
  const { cols } = battle.ground.grid;
  const winds = windsStanding(battle).filter((wind) => [...cells].some((cell) => wind.cells.has(cell)));
  if (winds.length < 1) return cells;
  const isOpen = (cell: number): boolean => cells.has(cell) && !winds.some((wind) => wind.cells.has(cell));
  const kept = new Set(isOpen(centre) ? [centre] : []);
  for (const cell of kept) {
    const col = cell % cols;
    const beside = [cell - cols, cell + cols, ...(col > 0 ? [cell - 1] : []), ...(col < cols - 1 ? [cell + 1] : [])];
    for (const next of beside) if (isOpen(next)) kept.add(next);
  }
  return kept;
}
