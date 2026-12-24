import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, footprintOf, type Place } from '@axe/domain/rules5e/battle-ground';
import { domesShutTo, isShutByDome } from '@axe/domain/rules5e/domes';
import { barriersShutTo, isStoppedByBarrier } from '@axe/domain/rules5e/force-cubes';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import type { AttackAction, Spell } from '@axe/domain/rules5e/rules-data';
import type { Sheet } from '@axe/domain/rules5e/wall-heights';
import { coveredCells, heightsIn, isAmong, openCells } from '@axe/domain/rules5e/wards';

/** How far a blow struck through an area that hedges creatures off has to reach beyond, in feet. */
const NEAR = 5;

/** Whether a spell hedges off a creature like somebody (see `Spell.hedges`). */
export function isHedged({ hedges }: Spell, { creature }: Pick<Fighter, 'creature'>): boolean {
  return hedges !== undefined && !countsAsOneOf(creature, hedges);
}

/** The areas left that hedge somebody off, but for its own, and the domes that let it neither in nor out. */
function hedgesAbout(battle: Battle, fighter: Fighter): StandingSpell[] {
  return battle.standing
    .filter((standing) => {
      const spell = battle.spellOf(standing.spell);
      return spell !== undefined && standing.from !== fighter.id && isHedged(spell, fighter);
    })
    .concat(domesShutTo(battle, fighter));
}

/** Those, and the barriers of cubes of force that do not let it through (see `barriersShutTo`). */
function shutAbout(battle: Battle, fighter: Fighter): StandingSpell[] {
  return [...hedgesAbout(battle, fighter), ...barriersShutTo(battle, fighter)];
}

/** Whether going from one space to another comes over the edge of an area: into it, or out of all of it. */
function isAcross(
  battle: Battle,
  standing: StandingSpell,
  area: ReadonlySet<number>,
  was: Footing,
  is: Footing
): boolean {
  const { grid } = battle.ground;
  const [from, to] = [footprintOf(grid, was), footprintOf(grid, is)];
  const [before, after] = [from, to].map((cells) => cells.filter((cell) => area.has(cell)).length);
  const goesIn = before < from.length && after === to.length;
  const comes = before === 0 && after > 0;
  const leaves = before === from.length && after < to.length;
  if (!goesIn && !comes && !leaves) return false;
  const edge = [...from, ...to].filter((cell) => area.has(cell));
  return openCells(battle, standing, edge).length > 0;
}

/**
 * Whether a step of a creature's is over the edge of an area that hedges it off (see `Spell.hedges`), as such areas lie
 * now: into it from outside, or out of it for one that was in it as it came. One half in it may yet go out, and one so
 * high `up` that the area does not reach it goes over it.
 */
export function hedgedOff(battle: Battle, fighter: Fighter, up = fighter.up): (from: number, to: number) => boolean {
  const { span } = fighter;
  const areas = shutAbout(battle, fighter)
    .filter((standing) => isAmong(heightsIn(battle, standing, span), up))
    .map((standing) => ({ standing, area: new Set(coveredCells(battle, standing)) }));
  if (areas.length === 0) return () => false;
  return (from, to) =>
    areas.some(({ standing, area }) => isAcross(battle, standing, area, { at: from, span }, { at: to, span }));
}

/**
 * The tops and the undersides of the areas that hedge a creature off, which it neither comes down nor up through into
 * them, nor goes out through of one all of it is in.
 */
export function hedgedOver(battle: Battle, fighter: Fighter): Sheet[] {
  const own = footprintOf(battle.ground.grid, fighter);
  return shutAbout(battle, fighter).flatMap((standing): Sheet[] => {
    const reached = heightsIn(battle, standing, fighter.span);
    const cells = new Set(openCells(battle, standing, coveredCells(battle, standing)));
    const inside = isAmong(reached, fighter.up) ? own.filter((cell) => cells.has(cell)).length : 0;
    if (inside > 0 && inside < own.length) return [];
    return [reached.low, reached.high + FEET_A_CELL].map((up) => ({ up, cells }));
  });
}

/**
 * Whether a blow a creature strikes at another would have it reach over the edge of an area that hedges it off: one
 * struck up close with nothing longer than its arm, and not a spell or a shot; or over that of a dome that lets neither
 * it nor anything it looses through, or of the barrier of a cube of force that stops what it strikes with.
 */
export function reachesOver(battle: Battle, by: Fighter, target: Footing, blow: Partial<AttackAction>): boolean {
  if (!blow.spell && isShutByDome(battle, by, target)) return true;
  if (isStoppedByBarrier(battle, by, target, blow)) return true;
  if (blow.spell || blow.to === 'ranged' || (blow.reach ?? NEAR) > NEAR) return false;
  const { grid } = battle.ground;
  if (blow.range && feetBetween(grid, by, target) > NEAR) return false;
  const isIn = (area: ReadonlySet<number>, one: Footing): boolean => footprintOf(grid, one).some((at) => area.has(at));
  return hedgesAbout(battle, by).some((standing) => {
    const area = new Set(openCells(battle, standing, coveredCells(battle, standing)));
    return isIn(area, by) !== isIn(area, target);
  });
}

/**
 * Those over whom the edge of an area that goes about with its caster has come, as the caster went from a cell to where
 * it is, up or down as well: whoever it hedges off that has come to be in it, or that it has left further off than it
 * goes, a wall that comes between them being no such edge.
 */
export function forcedThrough(battle: Battle, standing: StandingSpell, caster: Fighter, { at, up }: Place): Fighter[] {
  const spell = battle.spellOf(standing.spell);
  if (!spell || standing.cells || standing.from !== caster.id) return [];
  const { grid } = battle.ground;
  const about = battle.fighters.filter((one) => one !== caster && !one.dead && !one.gone && isHedged(spell, one));
  const partsIn = (): number[] => {
    const area = new Set(coveredCells(battle, standing));
    return about.map((one) => {
      const isReached = isAmong(heightsIn(battle, standing, one.span), one.up);
      return isReached ? footprintOf(grid, one).filter((cell) => area.has(cell)).length : 0;
    });
  };
  const now = partsIn();
  const here = { at: caster.at, up: caster.up };
  Object.assign(caster, { at, up });
  const was = partsIn();
  Object.assign(caster, here);
  return about.filter((one, nth) => {
    const cells = footprintOf(grid, one);
    const [before, after] = [was[nth], now[nth]];
    const farthest = Math.max(...cells.map((cell) => feetBetween(grid, caster, { at: cell, span: 1, up: one.up })));
    const isLeft = before === cells.length && after < before && farthest > (spell.area?.size ?? 0);
    const isForced = isLeft || (before === 0 ? after > 0 : before < cells.length && after === cells.length);
    return isForced && openCells(battle, standing, cells).length > 0;
  });
}

/**
 * Whether a step of a creature's that is so high `up` would have the edge of an area of its own that hedges others off
 * come over any of them, ending it (see `forcedThrough`), reckoned by how far off they are alone; nothing where it has
 * none.
 */
export function pressingOn(
  battle: Battle,
  fighter: Fighter,
  up = fighter.up
): ((from: number, to: number) => boolean) | undefined {
  const { grid } = battle.ground;
  const own = battle.standing.flatMap((standing) => {
    const spell = standing.from === fighter.id && !standing.cells ? battle.spellOf(standing.spell) : undefined;
    return spell?.hedges ? [spell] : [];
  });
  if (own.length === 0) return undefined;
  const about = battle.fighters.filter((one) => one !== fighter && !one.dead && !one.gone);
  return (from, to) =>
    own.some((spell) => {
      const isNear = (at: number, one: Fighter): boolean =>
        feetBetween(grid, { at, span: fighter.span, up }, one) <= (spell.area?.size ?? 0);
      return about.some((one) => isHedged(spell, one) && isNear(from, one) !== isNear(to, one));
    });
}
