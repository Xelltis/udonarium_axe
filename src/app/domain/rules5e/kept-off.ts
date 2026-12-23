import { hedgedOff } from '@axe/domain/rules5e/barriers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon, laysCondition } from '@axe/domain/rules5e/battle';
import {
  feetBetween,
  type Footing,
  isBesideWall,
  isInside,
  isUnderground,
  spaceAt,
} from '@axe/domain/rules5e/battle-ground';
import { circledOff } from '@axe/domain/rules5e/circles';
import { offTether } from '@axe/domain/rules5e/climbing-gear';
import { comesFrom } from '@axe/domain/rules5e/conditions';
import { pressesBarrier } from '@axe/domain/rules5e/force-cubes';
import { hinderedByHands } from '@axe/domain/rules5e/made-hands';
import { sentAlong } from '@axe/domain/rules5e/sent-along';

/** How near to the one that turned it one turned (see `Flight`) may come of its own will no nearer still. */
const TURNED_OFF = 30;

/** What a creature comes no nearer of its own will: from anywhere, or only so near that and nearer. */
export interface Shunned {
  readonly source: Footing;
  readonly within: number;
}

/**
 * What a fighter comes no nearer of its own will: one it is frightened of, from anywhere, and what a spell of that
 * one's sent out that it is frightened of as well (see `sentAlong`), and one that turned it, within 30 feet of that one.
 */
export function shunnedBy(battle: Battle, fighter: Fighter): Shunned[] {
  return fighter.effects.flatMap((one) => {
    const within = laysCondition(one, 'frightened') ? Infinity : one.flees === 'turned' ? TURNED_OFF : 0;
    const source = within > 0 ? comesFrom(battle, one) : undefined;
    const spirit = within === Infinity ? sentAlong(battle, one) : undefined;
    return [source, spirit].flatMap((each) => (each ? [{ source: each, within }] : []));
  });
}

/**
 * Whether a step is one something keeps a fighter so high `up` from, whatever it is minded to: over the edge of what
 * hedges it off (see `hedgedOff`), or of a circle that keeps it out or in (see `circledOff`), or into a hand that keeps
 * it off somebody (see `hinderedByHands`); any from where no wall is beside it, while magic holds it up in the air (see
 * `BoonGiven.lofted`), or that takes it too far from where it anchored itself (see `offTether`); and any at all while it
 * is inside of a creature, or in the ground (see `burrow`).
 */
export function heldOff(battle: Battle, fighter: Fighter, up = fighter.up): (from: number, to: number) => boolean {
  if (isInside(fighter) || isUnderground(fighter)) return () => true;
  const [hedges, circles] = [hedgedOff(battle, fighter, up), circledOff(battle, fighter, up)];
  const [hands, presses] = [hinderedByHands(battle, fighter), pressesBarrier(battle, fighter)];
  const isAloft = hasBoon(fighter, 'lofted') && (up ?? 0) > 0;
  const lets = (at: number): boolean => !isAloft || isBesideWall(battle.ground, { at, span: fighter.span, up });
  const isTooFar = offTether(battle, fighter);
  return (from, to) =>
    hedges(from, to) || circles(from, to) || hands(from, to) || presses(from, to) || !lets(from) || isTooFar(to);
}

/**
 * Whether a step over the ground brings a fighter nearer what it comes no nearer of its own will (see
 * {@link shunnedBy}).
 */
export function bringsNear(battle: Battle, fighter: Fighter): (from: number, to: number) => boolean {
  const shunned = shunnedBy(battle, fighter);
  if (shunned.length === 0) return () => false;
  const { ground } = battle;
  const feetTo = (at: number, source: Footing): number =>
    feetBetween(ground.grid, spaceAt(ground, fighter, at), source);
  return (from, to) =>
    shunned.some(({ source, within }) => feetTo(to, source) <= within && feetTo(to, source) < feetTo(from, source));
}
