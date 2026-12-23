import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { armsOfOwn, sheetIn } from '@axe/domain/rules5e/grips';
import type { AttackAction, CreatureAction } from '@axe/domain/rules5e/rules-data';
import { heldAs } from '@axe/domain/rules5e/weapons';

/** Every blow a fighter strikes with its other hand, after one with a light weapon. */
function otherBlows({ creature: { bonus = [] } }: Fighter): AttackAction[] {
  return bonus.filter((one): one is AttackAction => one.kind === 'attack' && one.offHand === true);
}

/**
 * Whether a fighter has a blow of its other hand to strike for its bonus action: once a turn, after one with a light
 * weapon, and where it is not part of the action that one was.
 */
export function mayUseOther({ spent }: Fighter, { name }: Pick<CreatureAction, 'name'>): boolean {
  return spent.light === true && !spent.twinned && !spent.pending?.some(({ of }) => of.includes(name));
}

/** Forgets what a fighter shot with what it did before, as it goes on to do something else (see `isStillLoading`). */
export function beginAnew({ spent }: Fighter): void {
  spent.fired = undefined;
}

/**
 * Whether a weapon of a fighter's is yet to be loaded for a blow: one that takes a while to load shoots once for each
 * action, bonus action or reaction, however many attacks that comes to.
 */
export function isStillLoading({ spent }: Fighter, action: CreatureAction): boolean {
  return action.kind === 'attack' && spent.fired?.includes(heldAs(action.name)) === true;
}

/** How many of the blows of one action may be struck with a weapon: one, where it takes a while to load. */
export function timesLoaded(battle: Battle, action: CreatureAction, times: number): number {
  return action.kind === 'attack' && sheetIn(battle, action)?.loading ? Math.min(1, times) : times;
}

/**
 * Notes an attack a fighter makes with its action or its bonus action, before it is struck: one more of its Attack
 * action, by the newer rules, for a weapon to be taken in hand or put away with it; a light weapon struck with, for the
 * other hand to strike after, as part of the same action where that has a weapon it has mastered for it; what is shot
 * till it is loaded again; and the blow of the other hand, which is struck but once.
 */
export function noteAttack(battle: Battle, fighter: Fighter, action: CreatureAction, as: string): void {
  const { spent } = fighter;
  const isAttack = as === 'action';
  if (isAttack && battle.edition === '5.2.1' && armsOfOwn(fighter)) spent.swings = (spent.swings ?? 0) + 1;
  if (action.kind !== 'attack') return;
  const name = heldAs(action.name);
  if (sheetIn(battle, action)?.loading) spent.fired = [...(spent.fired ?? []), name];
  if (action.offHand) {
    spent.twinned = true;
    return;
  }
  if (!isAttack || !action.light) return;
  spent.light = true;
  if (armsOfOwn(fighter)) spent.lightWith = name;
  strikeWithin(fighter);
}

/** Has the blow of a fighter's other hand be part of its Attack action, where it has mastered a weapon that nicks. */
function strikeWithin(fighter: Fighter): void {
  const { spent } = fighter;
  const nicks = otherBlows(fighter).flatMap(({ name, nicks: isQuick }) => (isQuick ? [name] : []));
  const isThere = spent.pending?.some(({ of }) => of.some((name) => nicks.includes(name)));
  if (nicks.length < 1 || spent.twinned || isThere) return;
  spent.pending = [...(spent.pending ?? []), { times: 1, of: nicks }];
}
