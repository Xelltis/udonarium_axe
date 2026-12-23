import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { BoonGiven, Raging } from '@axe/domain/rules5e/rules-data';

/** What somebody does, or has done to it, that a rage may go on by. */
export type Fighting = 'attacks' | 'asks' | 'hurt';

/** The rage a fighter is in, where it is in one. */
export function rageOn(fighter: Fighter): (EffectOn & { boon: BoonGiven & { rage: Raging } }) | undefined {
  return fighter.effects.find((one): one is EffectOn & { boon: BoonGiven & { rage: Raging } } => !!one.boon?.rage);
}

/** What a rage of a fighter goes on by: the one it is in, or else the one it could go into. */
function keptBy(fighter: Fighter): Raging['kept'] {
  const on = rageOn(fighter);
  if (on) return on.boon.rage.kept;
  const rages = (fighter.creature.bonus ?? []).flatMap((one) => (one.kind === 'gives' ? (one.gives?.rage ?? []) : []));
  return rages[0]?.kept;
}

/**
 * Notes that a fighter has done, or suffered, what a rage of it goes on by, in the rage already or not (see
 * `Raging.kept`): by the older rules at any time, by the newer in its own turn alone.
 */
export function fightsOn(battle: Battle, fighter: Fighter, by: Fighting): void {
  const kept = keptBy(fighter);
  const isKept = kept === 'attackOrHurt' ? by !== 'asks' : by !== 'hurt' && battle.turn === fighter.id;
  if (kept !== undefined && isKept) fighter.fought = true;
}

/**
 * Whether the rage a fighter is in ends as its turn does, unless it fights on before that. By the newer rules one
 * goes on till the end of the turn after the one it began in.
 */
export function isCooling(fighter: Fighter): boolean {
  const on = rageOn(fighter);
  if (!on?.boon.rage.kept || fighter.fought) return false;
  return on.boon.rage.kept === 'attackOrHurt' || !on.fresh;
}

/** Ends the rage of a fighter that has not fought on as its turn ends, and has it begin anew to do so. */
export function coolOff(fighter: Fighter): Beat[] {
  const beats = isCooling(fighter) ? endRage(fighter) : [];
  fighter.fought = undefined;
  return beats;
}

/** Ends the rage of a fighter, where it is in one. */
export function endRage(fighter: Fighter): Beat[] {
  return dropEffects(fighter, ({ boon }) => boon?.rage !== undefined);
}
