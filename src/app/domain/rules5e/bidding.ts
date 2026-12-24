import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, canReact, freshTurn } from '@axe/domain/rules5e/battle';
import { isHeldBack } from '@axe/domain/rules5e/conditions';
import { familiarOf } from '@axe/domain/rules5e/familiars';
import { begin, forgoBlow, mayForgoBlow } from '@axe/domain/rules5e/many-blows';
import type { CreatureAction, MultiAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The name an attack a familiar makes at the word of whoever called it is told by. */
export const FAMILIAR_ATTACK = 'Familiar Attack';
/** What the key of such an attack begins with, the way it is had, the id of the familiar and the key of the blow after it. */
const BID = 'bid';
const BLOW = 'action/blow';

/** An attack a familiar may make at the word of whoever called it: the way that one has it, and what it strikes with. */
export interface Bidding {
  readonly striker: Fighter;
  readonly as: 'action' | 'bonus';
  readonly key: string;
}

/**
 * The attacks a fighter may have its familiar make now: with the reaction of that, in place of one of its own attacks
 * as it takes the Attack action (`bidsFamiliar`), or as a bonus action that has the familiar attack (`bidsQuickly`).
 */
export function biddingsOf(battle: Battle, fighter: Fighter): Bidding[] {
  const familiar = familiarOf(battle, fighter);
  if (!familiar || !canAct(familiar) || !canAct(fighter)) return [];
  const { spent } = fighter;
  const gives = canReact(familiar) && has(fighter, 'bidsFamiliar') && mayForgo(fighter);
  const quick = !spent.bonus && !isHeldBack(fighter, 'bonus') && has(fighter, 'bidsQuickly');
  const blows = (familiar.creature.actions ?? []).filter(({ kind }) => kind === 'attack');
  return [...(gives ? (['action'] as const) : []), ...(quick ? (['bonus'] as const) : [])].flatMap((as) =>
    blows.map(({ name }) => ({ striker: familiar, as, key: `${BLOW}/${name}` }))
  );
}

function has({ creature }: Fighter, does: 'bidsFamiliar' | 'bidsQuickly'): boolean {
  return creature.traits?.some((one) => one.does === does) === true;
}

/** Whether a fighter has an attack of the Attack action to forgo: one left of that, or that action to take yet. */
function mayForgo(fighter: Fighter): boolean {
  const { spent } = fighter;
  return spent.action ? mayForgoBlow(fighter) : !isHeldBack(fighter, 'action');
}

/** What an attack somebody has its familiar make is told apart by from everything else it can do. */
export function keyOfBidding({ striker, as, key }: Bidding): string {
  return [BID, as, striker.id, key].join('/');
}

/** The attack of a familiar behind a key; nothing for any other key, or for one it may not be had to make now. */
export function biddingBehind(battle: Battle, fighter: Fighter, key: string): Bidding | undefined {
  return key.startsWith(`${BID}/`) ? biddingsOf(battle, fighter).find((one) => keyOfBidding(one) === key) : undefined;
}

/** What a familiar strikes with as it is had to. */
export function blowOfBidding({ striker, key }: Bidding): CreatureAction | undefined {
  return striker.creature.actions?.find(({ kind, name }) => kind === 'attack' && key === `${BLOW}/${name}`);
}

/** Works something out, or has it done, with a familiar able to attack for once, as in a turn of its own. */
export function asItIsBid<T>({ striker }: Pick<Bidding, 'striker'>, work: () => T): T {
  const { spent, familiar } = striker;
  striker.spent = freshTurn();
  striker.familiar = undefined;
  try {
    return work();
  } finally {
    striker.spent = spent;
    striker.familiar = familiar;
  }
}

/**
 * Has a familiar attack as whoever called it has it do, and counts off what that takes of the two of them; none where it
 * does not.
 */
export function bid(fighter: Fighter, one: Bidding, strike: () => Beat[] | null, draw: Draw): Beat[] | null {
  const { striker, as } = one;
  const beats = asItIsBid(one, strike);
  if (!beats || beats.length < 1) return null;
  if (as === 'bonus') fighter.spent.bonus = true;
  else {
    forgo(fighter, draw);
    striker.reacted = true;
  }
  return [{ is: 'use', who: fighter.id, name: FAMILIAR_ATTACK, as, targets: [striker.id] }, ...beats];
}

/** Has a fighter forgo one attack of the Attack action, which it takes for that where it has not yet. */
function forgo(fighter: Fighter, draw: Draw): void {
  const { spent } = fighter;
  if (!spent.action) {
    spent.action = true;
    const isWhole = (one: CreatureAction): one is MultiAction => one.kind === 'multi' && one.attackAction === true;
    const whole = fighter.creature.actions?.find(isWhole);
    if (!whole) return;
    begin(fighter, whole, { as: 'action' }, draw);
  }
  forgoBlow(fighter);
}
