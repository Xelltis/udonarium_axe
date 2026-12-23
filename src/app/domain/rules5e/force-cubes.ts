import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { FORCE_CUBE } from '@axe/domain/rules5e/cube-faces';
import type { AttackAction, Creature, CubeFace } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';
import { coveredCells } from '@axe/domain/rules5e/wards';
import { isWeaponName } from '@axe/domain/rules5e/weapons';

/** The charges it loses as some magic comes at its barrier, as dice, by the spell or the thing that is of. */
const LOSSES: Readonly<Record<string, string>> = {
  disintegrate: '1d12',
  'horn-of-blasting': '1d10',
  passwall: '1d6',
  'prismatic-spray': '1d20',
  'wall-of-fire': '1d4',
};

/** A barrier that stands about somebody, what it stops, and the cells it is about. */
interface Barrier {
  readonly standing: StandingSpell;
  readonly face: CubeFace;
  readonly cells: ReadonlySet<number>;
}

function barriersIn(battle: Battle): Barrier[] {
  return battle.standing.flatMap((standing) => {
    const face = battle.spellOf(standing.spell)?.barrier;
    return face ? [{ standing, face, cells: new Set(coveredCells(battle, standing)) }] : [];
  });
}

const UNLIVING: readonly string[] = ['construct', 'undead'];

/**
 * Whether a creature does not go through a barrier: the living where it stops what lives, and what is not alive where it
 * stops that, or whoever has armour on or a weapon about it, which do not go through with it.
 */
function stopsBody(face: CubeFace, { type, wears, tags, arms }: Creature): boolean {
  if (face === 'all') return true;
  const isAlive = !UNLIVING.includes(type);
  if (face === 'life') return isAlive;
  const isLaden = wears !== undefined || tags?.includes('shield') === true || (arms?.pack.weapons.length ?? 0) > 0;
  return face === 'matter' && (!isAlive || isLaden);
}

/** The barriers that keep somebody out of them, or in, but for their own. */
export function barriersShutTo(battle: Battle, fighter: Fighter): StandingSpell[] {
  return barriersIn(battle).flatMap(({ standing, face }) =>
    standing.from !== fighter.id && stopsBody(face, fighter.creature) ? [standing] : []
  );
}

/**
 * Whether a barrier stands between somebody and whom they strike at that what they strike with does not go through: what
 * is made and carried where it stops what is not alive, and a part of their body, or their bare hands, where it stops
 * what is. A spell is kept out as magic is (see `stopsMagic`).
 */
export function isStoppedByBarrier(
  battle: Battle,
  by: Fighter,
  target: Footing,
  { name, spell, weapon, to }: Partial<AttackAction>
): boolean {
  if (spell) return false;
  const isMade = weapon === true || to === 'ranged' || (name !== undefined && isWeaponName(battle.edition, name));
  const isAlive = !UNLIVING.includes(by.creature.type);
  const { grid } = battle.ground;
  return barriersIn(battle).some(
    ({ face, cells }) =>
      (face === 'all' || face === (isMade || !isAlive ? 'matter' : 'life')) && goesThrough(grid, by, target, cells)
  );
}

/** Whether a straight way from one space to another goes over the edge of an area: into it, out of it or across it. */
function goesThrough(grid: Battle['ground']['grid'], from: Footing, to: Footing, cells: ReadonlySet<number>): boolean {
  const isIn = (one: Footing): boolean => footprintOf(grid, one).some((cell) => cells.has(cell));
  if (isIn(from) !== isIn(to)) return true;
  if (isIn(from)) return false;
  const [a, b] = [from, to].map(({ at, span }) => ({
    x: (at % grid.cols) + span / 2,
    y: Math.floor(at / grid.cols) + span / 2,
  }));
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 4));
  return Array.from({ length: steps }, (_, nth) => (nth + 1) / steps).some((share) => {
    const [x, y] = [a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share];
    return cells.has(Math.floor(y) * grid.cols + Math.floor(x));
  });
}

/**
 * Whether a step of whoever has a barrier about them would have the edge of it come over somebody that does not go
 * through it, whom they come no nearer to for as long as it stands; nothing where they have none.
 */
export function pressesBarrier(battle: Battle, fighter: Fighter): (from: number, to: number) => boolean {
  const own = barriersIn(battle).filter(({ standing }) => standing.from === fighter.id);
  if (own.length < 1) return () => false;
  const { grid } = battle.ground;
  const held = battle.fighters.filter(
    (one) => one !== fighter && !one.dead && !one.gone && own.some(({ face }) => stopsBody(face, one.creature))
  );
  const isNear = (at: number, one: Fighter): boolean =>
    feetBetween(grid, { at, span: fighter.span, up: fighter.up }, one) <= 5;
  return (from, to) => held.some((one) => isNear(from, one) !== isNear(to, one));
}

/** Has the last face pressed be the only one that does anything. */
export function settleBarriers(battle: Battle): Beat[] {
  const all = barriersIn(battle).map(({ standing }) => standing);
  const over = all.filter((one, at) => all.slice(at + 1).some(({ from }) => from === one.from));
  return over.length < 1 ? [] : dropStanding(battle, (one) => !over.includes(one));
}

/**
 * Has a cube of force lose charges as some magic comes at its barrier from outside, by the spell or the thing that is
 * of; with none left the barrier is gone.
 */
export function wearBarriers(battle: Battle, name: string, by: Fighter, over: readonly number[], draw: Draw): Beat[] {
  const dice = Object.hasOwn(LOSSES, name) ? LOSSES[name] : undefined;
  if (dice === undefined) return [];
  return barriersIn(battle).flatMap(({ standing, cells }): Beat[] => {
    const owner = fighterOf(battle, standing.from);
    const isInside = footprintOf(battle.ground.grid, by).some((cell) => cells.has(cell));
    if (!owner || isInside || !over.some((cell) => cells.has(cell))) return [];
    const most = owner.creature.actions?.find(({ pool }) => pool === FORCE_CUBE)?.perDay ?? 0;
    const count = rollDice(dice, draw).total;
    owner.used[FORCE_CUBE] = Math.min(most, (owner.used[FORCE_CUBE] ?? 0) + count);
    const isOver = owner.used[FORCE_CUBE] >= most;
    const lost: Beat = { is: 'wearsAway', who: owner.id, name: FORCE_CUBE, count, ...(isOver ? { isOver } : {}) };
    return isOver ? [lost, ...dropStanding(battle, (one) => one !== standing)] : [lost];
  });
}
