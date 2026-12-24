import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { orderIn } from '@axe/domain/rules5e/battle';
import { isSurprised, traitOf } from '@axe/domain/rules5e/conditions';
import { orderOf } from '@axe/domain/rules5e/initiative';

/** How much lower one who takes two turns in the first round has its second than its first. */
const LATER_BY = 10;

/** What the place of somebody's second turn goes by in the order of a round. */
export function secondOf(id: string): string {
  return `${id} 2`;
}

/** What a place in the order of a fight goes by: what its owner rolled, and less for a second turn. */
export function initiativeAt(fighters: readonly Fighter[], place: string): number | undefined {
  const own = fighters.find(({ id }) => id === place)?.initiative;
  if (own !== undefined) return own;
  const second = fighters.find(({ id }) => secondOf(id) === place);
  return second && second.initiative - LATER_BY;
}

/** Those who take two turns in the first round of the fight that begins, but for whoever is surprised. */
export function twiceIn(fighters: readonly Fighter[]): string[] {
  return fighters.filter((one) => traitOf(one, 'actsTwice') && !isSurprised(one)).map(({ id }) => id);
}

/** Whether the second turn of one comes ahead of the turn of another, those with the same number as at any time. */
function isAhead(one: Fighter, of: Fighter): boolean {
  return orderOf({ fighters: [{ ...one, initiative: one.initiative - LATER_BY }, of] })[0].id === one.id;
}

/**
 * Who of those with a second turn yet to come in the first round has it now, before whoever the round comes to next, or
 * before the round is over where that is nobody: the one it comes to first, of several.
 */
export function secondDue(
  { fighters, round }: Pick<Battle, 'fighters' | 'round'>,
  again: readonly string[],
  next: Fighter | undefined
): string | undefined {
  if (round !== 1) return undefined;
  const [first] = orderOf({ fighters: fighters.filter(({ id, dead }) => again.includes(id) && !dead) });
  return first && (!next || isAhead(first, next)) ? first.id : undefined;
}

/** The order all of a fight act in, with the second turn of one in its place. */
export function orderWithSecond(battle: Pick<Battle, 'order' | 'fighters'>, who: string): readonly string[] {
  const order = [...orderIn(battle)];
  const one = battle.fighters.find(({ id }) => id === who);
  if (!one) return order;
  const at = order.findIndex((id) => {
    const other = battle.fighters.find((each) => each.id === id);
    return other !== undefined && other !== one && isAhead(one, other);
  });
  order.splice(at < 0 ? order.length : at, 0, secondOf(who));
  return order;
}
