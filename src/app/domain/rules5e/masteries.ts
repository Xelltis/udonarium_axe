import { PUSH, SAP, SLOW } from '@axe/domain/rules5e/adventurer-kit';
import type { Use } from '@axe/domain/rules5e/blows';
import type { AttackAction, HitEffect, Mastery } from '@axe/domain/rules5e/rules-data';

/** What each mastery that may take the place of a weapon's own does as the weapon hits. */
const MASTERIES: Readonly<Partial<Record<Mastery, HitEffect>>> = { push: PUSH, sap: SAP, slow: SLOW };

/** A blow with a mastery in place of the one its weapon has, all else about it as it is. */
function blowWith(blow: AttackAction, mastery: Mastery): AttackAction {
  const { hit = {}, maxSize: _, grazes: __, cleaves: ___, nicks: ____, then, ...rest } = blow;
  const { pushes: _____, gives: ______, ifHarmed: _______, ...kept } = hit;
  return { ...rest, ...(then && !then.may ? { then } : {}), hit: { ...kept, ...MASTERIES[mastery] } };
}

/**
 * A use, or for a blow whose weapon may have another mastery in place of its own for one attack (see
 * `AttackAction.masteries`), one for each of those, its own first.
 */
export function inEachMastery(use: Use): Use[] {
  const { action } = use;
  if (action.kind !== 'attack' || !action.masteries) return [use];
  return action.masteries.map((way, nth) => ({ ...use, way, action: nth > 0 ? blowWith(action, way) : action }));
}
