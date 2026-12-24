import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, isEthereal } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import type { CreatureAction, Spell } from '@axe/domain/rules5e/rules-data';

/** How many feet off a familiar may be at the most to lend its senses or its touch to whoever called it. */
export const FAMILIAR_WITHIN = 100;
/** The feet a spell reaches that takes a touch. */
const TOUCH = 5;
/** The spells that reach as far as a touch though their range is their caster itself. */
const FROM_ITSELF: readonly string[] = ['vampiric-touch'];

/** The familiar somebody has at its side, up and about. */
export function familiarOf({ fighters, about = [] }: Battle, { id }: Pick<Fighter, 'id'>): Fighter | undefined {
  return [...fighters, ...about].find((one) => one.familiar && one.calledBy === id && isUp(one));
}

/** Whether a familiar is near enough to whoever called it to share anything with that one, and on one plane with it. */
export function isInTouch({ ground, edition }: Battle, caller: Fighter, familiar: Fighter): boolean {
  if (isEthereal(caller) !== isEthereal(familiar)) return false;
  if (edition === '5.1' && caller.creature.traits?.some(({ does }) => does === 'chainVoice')) return true;
  return feetBetween(ground.grid, caller, familiar) <= FAMILIAR_WITHIN;
}

/** Whether something is an attack, which a familiar never makes of its own. */
export function isAttacking({ kind, anybodys }: CreatureAction): boolean {
  return kind === 'attack' || kind === 'multi' || anybodys === true;
}

/** Whether a fighter never attacks, being a familiar, or called up only to be taken along. */
export function neverAttacks({ familiar, tame }: Pick<Fighter, 'familiar' | 'tame'>): boolean {
  return familiar === true || tame === true;
}

/** Whether a fighter may do something by what it is: anything but an attack for one that never attacks. */
export function mayByItself(fighter: Fighter, { action }: Pick<Use, 'action'>): boolean {
  return !neverAttacks(fighter) || !isAttacking(action);
}

/**
 * The familiar that may deliver a spell of whoever called it as though it had cast that itself: one that takes a touch,
 * with the reaction the familiar has left.
 */
export function delivererOf(battle: Battle, caller: Fighter, { id, range, area }: Spell): Fighter | undefined {
  if (range !== TOUCH || area || FROM_ITSELF.includes(id)) return undefined;
  const familiar = familiarOf(battle, caller);
  const may = familiar && canReact(familiar) && feetBetween(battle.ground.grid, caller, familiar) <= FAMILIAR_WITHIN;
  return may && isEthereal(caller) === isEthereal(familiar) ? familiar : undefined;
}

/** Has the familiar a spell is cast through that takes a touch spend its reaction on delivering it. */
export function deliver(battle: Battle, caller: Fighter, { cast, through }: Pick<Use, 'cast' | 'through'>): void {
  if (!cast || through === undefined) return;
  const familiar = delivererOf(battle, caller, cast.spell);
  if (familiar?.id === through) familiar.reacted = true;
}
