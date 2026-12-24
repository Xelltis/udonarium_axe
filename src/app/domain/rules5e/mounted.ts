import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf } from '@axe/domain/rules5e/battle';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';

/** The tag of somebody's own creature that is set up on the table as one to be ridden, whatever the books say of its kind. */
export const MOUNT = 'mount';

/** Whom a creature rides, where it rides anybody. */
export function mountOf(battle: Battle, { riding }: Pick<Fighter, 'riding'>): Fighter | undefined {
  return riding && fighterOf(battle, riding.on);
}

/** Those on the back of a creature, whoever leads it first. */
export function thoseOn(battle: Battle, { id }: Pick<Fighter, 'id'>): Fighter[] {
  const on = battle.fighters.filter(({ riding }) => riding?.on === id);
  return on.sort((a, b) => Number(b.riding?.leads === true) - Number(a.riding?.leads === true));
}

/** Whether somebody is on a mount or bears a rider, and so goes nowhere but where the two of them go together. */
export function isPaired(battle: Battle, fighter: Fighter): boolean {
  return fighter.riding !== undefined || thoseOn(battle, fighter).length > 0;
}

/** Somebody as it is off the back of whom it rides: as large as it is by itself, that one among the others about it. */
export function onFoot(fighter: Fighter): Fighter {
  if (!fighter.riding) return fighter;
  return { ...fighter, riding: undefined, span: CELLS_OF_SIZE[fighter.creature.size] };
}

/** The mount a creature leads, as long as it can do anything: one whose rider cannot goes as it likes. */
export function mountLedBy(battle: Battle, rider: Fighter): Fighter | undefined {
  return rider.riding?.leads && canAct(rider) ? mountOf(battle, rider) : undefined;
}

/** Whoever leads a creature, as long as that one can do anything. */
export function leaderOf(
  battle: { readonly fighters: readonly Fighter[] },
  mount: Pick<Fighter, 'id'>
): Fighter | undefined {
  return battle.fighters.find((one) => one.riding?.on === mount.id && one.riding.leads && canAct(one));
}

/**
 * The steed a spell has bound to somebody by the older rules, while that one is on it: whatever it casts on itself alone
 * it may have go to that as well.
 */
export function steedAlong(battle: Battle, caster: Fighter): Fighter | undefined {
  if (battle.edition !== '5.1') return undefined;
  const mount = mountOf(battle, caster);
  const isOwn = mount?.effects.some(({ binds, name, from }) => binds && name === 'find-steed' && from === caster.id);
  return isOwn ? mount : undefined;
}

/** Whether a creature has had its turn of this round within that of whoever leads it, and has none of its own. */
export function wentLed({ round }: Pick<Battle, 'round'>, { ledIn }: Pick<Fighter, 'ledIn'>): boolean {
  return ledIn?.round === round;
}

/** Does something with somebody as though the turn were that one's, whosever it is. */
export function asTurnOf<T>(battle: Battle, { id }: Pick<Fighter, 'id'>, run: () => T): T {
  const { turn } = battle;
  battle.turn = id;
  try {
    return run();
  } finally {
    battle.turn = turn;
  }
}
