import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rangeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { KNOCKED_OUT } from '@axe/domain/rules5e/knocked-out';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';

/** Holding a blow back so as not to kill, and being asked no more of it in the fight, killing whoever falls. */
const SPARES: AskOption = { id: 'spares', name: 'Spare Its Life' };
const SPARES_NONE: AskOption = { id: 'none', name: 'Spare Nobody in This Fight' };

/** Has something be done to somebody as part of an attack made at it from near, or of none (see {@link sparesLife}). */
export function withBlowFromNear<T>(
  battle: Battle,
  by: Fighter,
  target: Fighter,
  isFromNear: boolean,
  run: () => T
): T {
  const before = battle.striking;
  battle.striking = isFromNear ? { by: by.id, at: target.id } : undefined;
  try {
    return run();
  } finally {
    battle.striking = before;
  }
}

/** Whether an attack at somebody is made from near, and is neither thrown nor shot, where it stands. */
export function isBlowFromNear(battle: Battle, by: Fighter, target: Fighter, action: AttackAction): boolean {
  return rangeOfBlow(action, feetBetween(battle.ground.grid, by, target))?.far !== true;
}

/**
 * Whether whoever brings a creature down with an attack from near knocks it out in place of killing it, asked as it
 * does. One left to itself kills, and one that has said so is asked no more in the fight. A creature nothing makes
 * unconscious is not to be knocked out.
 */
export function sparesLife(battle: Battle, target: Fighter, by: string | undefined, name: string): boolean {
  const { striking } = battle;
  const striker = striking?.at === target.id && striking.by === by ? fighterOf(battle, striking.by) : undefined;
  if (!striker || striker.unsparing || target.creature.conditionImmune?.includes('unconscious')) return false;
  const about = { is: 'fells', who: striker.id, at: target.id, name } as const;
  const pick = decide(battle, striker, about, [SPARES, SPARES_NONE], () => PASS);
  if (pick === SPARES_NONE.id) striker.unsparing = true;
  return pick === SPARES.id;
}

/** What one knocked out is under (see `KNOCKED_OUT`): by the newer rules, for the hour of rest it begins with it. */
export const OUT_COLD = { name: KNOCKED_OUT, given: { is: 'unconscious', until: 'hour' } } as const;
