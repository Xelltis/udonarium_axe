import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, freshTurn, isUp } from '@axe/domain/rules5e/battle';
import { releasable } from '@axe/domain/rules5e/grappling';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';

/** What the key of a blow struck through a chain brought to life begins with, its id and the key of the blow after it. */
const LASH = 'lash';
/** The one blow such a chain strikes. */
const LASH_BLOW = 'action/blow/Chain';

/** A chain that may strike, and the key of what it strikes with. */
export interface Lash {
  readonly striker: Fighter;
  readonly key: string;
}

/** Whether somebody is a chain brought to life, which strikes only as whoever woke it has it do. */
export function isLasher({ called }: Pick<Fighter, 'called'>): boolean {
  return called?.id === 'animated-chain';
}

/**
 * Has each of the chains a fighter has brought to life be ready to strike once as that one strikes several blows of its
 * own on its turn: all but those that hold somebody.
 */
export function readyLashes(battle: Battle, fighter: Fighter): void {
  const chains = battle.fighters.filter(
    (one) => isLasher(one) && one.calledBy === fighter.id && isUp(one) && releasable(battle, one).length < 1
  );
  if (chains.length < 1) return;
  for (const one of chains) one.spent = freshTurn();
  fighter.spent.lashes = chains.map(({ id }) => id);
}

/** Those of a fighter's chains that may still strike. */
export function lashesLeft(battle: Battle, { spent }: Fighter): Lash[] {
  return (spent.lashes ?? []).flatMap((id) => {
    const striker = fighterOf(battle, id);
    return striker && isUp(striker) ? [{ striker, key: LASH_BLOW }] : [];
  });
}

/** What the blow of a chain is told apart by from everything else whoever woke it can do. */
export function keyOfLash({ striker, key }: Lash): string {
  return `${LASH}/${striker.id}/${key}`;
}

/** The chain a key has strike, and what it does that by; nothing for any other key, or for one that may not strike now. */
export function lashBehind(battle: Battle, fighter: Fighter, key: string): Lash | undefined {
  return key.startsWith(`${LASH}/`) ? lashesLeft(battle, fighter).find((one) => keyOfLash(one) === key) : undefined;
}

/** Works something out, or has it done, with a chain able to act for once, which does nothing by itself. */
export function asItLashes<T>({ striker }: Lash, work: () => T): T {
  const { idle } = striker;
  striker.idle = undefined;
  const worked = work();
  striker.idle = idle;
  return worked;
}

/** Has a chain strike as whoever woke it has it do, which it may not again as that one goes on; none where it does not. */
export function lash(fighter: Fighter, one: Lash, strike: () => Beat[] | null): Beat[] | null {
  const beats = asItLashes(one, strike);
  if (beats) fighter.spent.lashes = fighter.spent.lashes?.filter((id) => id !== one.striker.id);
  return beats;
}

/** What a chain strikes with. */
export function blowOfLash({ striker }: Lash): CreatureAction | undefined {
  return striker.creature.actions?.find(({ kind, name }) => kind === 'attack' && LASH_BLOW.endsWith(`/${name}`));
}
