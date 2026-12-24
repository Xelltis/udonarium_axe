import type { Fighter } from '@axe/domain/rules5e/battle';
import { isDown } from '@axe/domain/rules5e/battle';
import { kindsDealtBy } from '@axe/domain/rules5e/bending';
import type { BoonGiven } from '@axe/domain/rules5e/rules-data';

/** What being got up again as its turn starts is worth to one lying down, and to one that has lost half of its own. */
const RAISED = 14;
const SOON_RAISED = 3;

/** What it is worth to one that somebody about deals the kind of harm it is given resistance to. */
const HALVED = 4;

/**
 * What it is worth to one to be in an aura that keeps those in it alive: having what withers it halved where one of
 * those it fights deals that, and getting up again as its turn starts (see `BoonGiven.revives`).
 */
export function worthOfLiving(gift: BoonGiven, one: Fighter, foes: readonly Fighter[]): number {
  const deals = new Set(foes.flatMap(({ creature }) => kindsDealtBy(creature)));
  const halves = gift.wholeHp === true && gift.resists?.some((kind) => deals.has(kind)) === true;
  const raised = isDown(one) ? RAISED : one.hp * 2 <= one.maxHp ? SOON_RAISED : 1;
  return (halves ? HALVED : 0) + (gift.revives ? raised : 0);
}
