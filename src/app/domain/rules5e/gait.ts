import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, flies, hasBoon, homeOf } from '@axe/domain/rules5e/battle';
import {
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  hasRoom,
  isEthereal,
  type Mover,
} from '@axe/domain/rules5e/battle-ground';
import { hasCondition, scoreOf, traitOf } from '@axe/domain/rules5e/conditions';
import { walksOnWater } from '@axe/domain/rules5e/immersion';
import { type Ability, modifierOf } from '@axe/domain/rules5e/rules-data';
import { isUnbound } from '@axe/domain/rules5e/unbound';
import { groundPast } from '@axe/domain/rules5e/wall-heights';

/** What stops one on the ethereal plane, which goes any way it likes: the edge of the board, and walls of force. */
function moverOnEthereal({ at, span, up }: Fighter): Mover {
  return { at, span, ...(up ? { up } : {}), flies: true, sureFooted: true, opens: true, narrowest: 1, phases: true };
}

/**
 * How a fighter gets about as it is now: on the wing where it flies and is not lying down, through openings one size
 * smaller than it is by drawing itself in, or through any at all, or through walls, and by leaping, but for one down in
 * a pit; over whatever is on the ground where it goes about on the ceiling; and on the ethereal plane through anything
 * (see `moverOnEthereal`).
 */
export function moverOf(fighter: Fighter): Mover {
  if (isEthereal(fighter)) return moverOnEthereal(fighter);
  const { span, spent, creature } = fighter;
  const flows = hasBoon(fighter, 'flows');
  const lies = hasCondition(fighter, 'prone');
  const isDown = (fighter.up ?? 0) < 0;
  return {
    at: fighter.at,
    span,
    ...(fighter.up ? { up: fighter.up } : {}),
    ...(fighter.overhead && !(flies(fighter) && !lies) ? { overhead: true } : {}),
    flies: (flies(fighter) && !lies) || fighter.overhead === true,
    sureFooted: isUnbound(fighter) || hasBoon(fighter, 'floats'),
    ...(walksOnWater(fighter) ? { treads: true } : {}),
    opens:
      scoreOf(fighter, 'int') > 3 && (creature.builtAs ?? creature.type) !== 'beast' && !hasBoon(fighter, 'bodiless'),
    narrowest: flows ? 1 : Math.max(1, span - 1),
    flows,
    ...(homeOf(fighter) === 'party' ? {} : { strange: true }),
    phases: traitOf(fighter, 'incorporeal') !== undefined,
    ...(lies || isDown ? {} : { leaps: longJumpOf(fighter), onFoot: spent.onFoot ?? 0 }),
  };
}

/**
 * How one of the party gets about from a cell while nobody fights: through doors, where it opens them, on the wing
 * where it flies, and on the ethereal plane through anything; and leaping over nothing.
 */
export function strollerOf(fighter: Fighter, at = fighter.at, opens = true): Mover {
  const { flies: isUp, phases, treads, ...mover } = moverOf(fighter);
  if (isEthereal(fighter)) return { ...mover, at, flies: isUp, phases };
  return { at, span: fighter.span, opens, ...(isUp ? { flies: true } : {}), ...(treads ? { treads } : {}) };
}

/**
 * How far a creature leaps along the ground, in feet: with a run up as many as it has strength, or another ability
 * where it leaps by that, and more where something of it lets it go further with one; half as many as it has of that
 * ability without, but for what leaps so far from where it stands. What makes its leaps so many times longer does so
 * to either.
 */
export function longJumpOf(fighter: Fighter): { running: number; standing: number } {
  const leaps = (fighter.creature.traits ?? []).flatMap((trait) => trait.leaps ?? []);
  const by = leaps.reduce<Ability>((ability, one) => one.by ?? ability, 'str');
  const score = scoreOf(fighter, by);
  const more = leaps.reduce(
    (sum, one) => sum + (one.plus ? Math.max(0, modifierOf(scoreOf(fighter, one.plus))) : 0),
    0
  );
  const far = (runs: boolean): number =>
    Math.max(0, ...leaps.map((one) => (one.far !== undefined && (runs || !one.running) ? one.far : 0)));
  const times = boonsOf(fighter).reduce((all, { leapTimes = 1 }) => all * leapTimes, 1);
  return { running: Math.max(score + more, far(true)) * times, standing: Math.max(score / 2, far(false)) * times };
}

/**
 * How high a creature jumps straight up, in feet: with a run up three and the modifier of its strength, or of another
 * ability where it jumps by that; half of it without; and as high as something of it lets it with either. What makes its
 * jumps so many times longer does so to these too.
 */
export function highJumpOf(fighter: Fighter): { running: number; standing: number } {
  const leaps = (fighter.creature.traits ?? []).flatMap((trait) => trait.leaps ?? []);
  const by = leaps.reduce<Ability>((ability, one) => one.by ?? ability, 'str');
  const own = Math.max(0, 3 + modifierOf(scoreOf(fighter, by)));
  const high = Math.max(0, ...leaps.map((one) => one.high ?? 0));
  const times = boonsOf(fighter).reduce((all, { leapTimes = 1 }) => all * leapTimes, 1);
  return { running: Math.max(own, high) * times, standing: Math.max(own / 2, high) * times };
}

/**
 * Whether a creature is in less room than it takes up, where that is any trouble to it: by the older rules it strikes
 * the worse there, saves the worse with dexterity, and is struck at the better.
 */
export function isSqueezed({ edition, ground }: Battle, fighter: Fighter): boolean {
  if (edition !== '5.1' || fighter.span === 1) return false;
  const { flies: up, opens, flows, phases } = moverOf(fighter);
  return !flows && !phases && !hasRoom(ground, fighter, up, opens);
}

/** Whether a space has something in it, as high up as it is, that a creature going through walls is inside of there. */
export function isInWalls({ ground }: Battle, space: Footing): boolean {
  const here = groundPast(ground, space);
  return footprintOf(ground.grid, space).some((cell) => groundIs(here, cell, GROUND.solid | GROUND.door));
}

/**
 * Whether a creature may be in the space of another, and stop there: for what it is itself, in that of a foe or of
 * anybody, or for what the other is.
 */
export function mayShare(fighter: Fighter, other: Fighter): boolean {
  if (hasBoon(other, 'entered')) return true;
  return boonsOf(fighter).some(({ enters }) => enters === 'any' || (enters === 'foes' && other.side !== fighter.side));
}
