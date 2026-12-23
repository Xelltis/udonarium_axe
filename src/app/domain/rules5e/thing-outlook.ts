import { isOutOfShot } from '@axe/domain/rules5e/ammo';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { type Footing, hasLine } from '@axe/domain/rules5e/battle-ground';
import { chanceToHit, modeOfBlowAt, rangeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { ridersOf, withRiders } from '@axe/domain/rules5e/blow-riders';
import { strikeShiftOf } from '@axe/domain/rules5e/conditions';
import { coverAgainst } from '@axe/domain/rules5e/cover';
import { hasHandsFor } from '@axe/domain/rules5e/hands';
import { firstKind, rollsOf } from '@axe/domain/rules5e/harm';
import { asImbued } from '@axe/domain/rules5e/imbued';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { holdersOf, spotOf, strikesThings, type StruckThing } from '@axe/domain/rules5e/struck-things';
import { harmARound } from '@axe/domain/rules5e/summons';
import { pastThreshold, sectionKindOf, thingShareOf } from '@axe/domain/rules5e/wall-sections';

/**
 * What striking at a thing has to look forward to: how likely a blow is to land, and the damage it does it on average.
 */
export interface ThingOutlook {
  readonly chance: number;
  readonly harm: number;
}

const NONE: ThingOutlook = { chance: 0, harm: 0 };

/**
 * What an attack on a thing has to look forward to, from where the attacker stands, or its `origin` is: nothing where
 * it does not reach it, nor where a wall lies between; a section of a wall being itself what there is to strike.
 */
export function outlookAtThing(
  battle: Battle,
  attacker: Fighter,
  given: AttackAction,
  struck: StruckThing,
  more: { magical?: boolean; plus?: number; origin?: Footing } = {}
): ThingOutlook {
  if (!strikesThings(given)) return NONE;
  const action = asImbued(attacker, given);
  const from = more.origin ?? attacker;
  const spot = spotOf(battle, from, struck);
  const range = rangeOfBlow(action, spot.feet);
  if (!range || (!struck.section && !hasLine(battle.ground, from, spot.at))) return NONE;
  if (!hasHandsFor(battle, attacker, action, range.far) || isOutOfShot(battle, attacker, action, range.far))
    return NONE;
  const mode = modeOfBlowAt(battle, attacker, spot.at, range, action, holdersOf(struck));
  const shift = strikeShiftOf(attacker, action, battle.edition);
  const ac = struck.ac + coverAgainst(attacker, action, spot.cover);
  const chance = chanceToHit(battle, attacker, action.bonus + shift.hit, ac, mode);
  const plain = action.hit?.damage ? { damage: action.hit.damage } : {};
  const riders = ridersOf(battle, attacker, undefined, action, { far: range.far, spell: more.magical === true, mode });
  const rolls = rollsOf(battle, withRiders(plain, riders), attacker, undefined, { far: range.far });
  const kindOf = sectionKindOf(struck.takes);
  const first = firstKind(rolls);
  const harm = rolls.reduce((sum, { dice, type }, at) => {
    const plus = at === 0 ? (more.plus ?? 0) + shift.harm : 0;
    return sum + Math.max(0, averageOf(dice) + plus) * thingShareOf(attacker, struck.takes, kindOf(type, first));
  }, 0);
  return { chance, harm: pastThreshold(struck.takes, harm) };
}

/**
 * How many turns a creature is taken to need to break a thing right by it, with the best of its attacks at that as
 * often as it strikes in a turn; endless for one that does it no harm.
 */
export function turnsToBreak(battle: Battle, attacker: Fighter, struck: StruckThing): number {
  const { creature } = attacker;
  let best = 0;
  for (const action of creature.actions ?? []) {
    if (action.kind !== 'attack') continue;
    const { chance, harm } = outlookAtThing(battle, attacker, action, struck);
    best = Math.max(best, chance * harm);
  }
  return best > 0 ? struck.hp / (best * blowsARound(creature)) : Infinity;
}

/** How many blows a creature is taken to strike in a round: the harm it does in one, by that of its hardest blow. */
export function blowsARound(creature: Creature): number {
  const harms = (creature.actions ?? []).map((action) =>
    action.kind === 'attack' ? (action.hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0) : 0
  );
  const hardest = Math.max(0, ...harms);
  return hardest > 0 ? Math.max(1, Math.round(harmARound(creature) / hardest)) : 1;
}
