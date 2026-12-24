import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, homeOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, atLeisure, mayActAside } from '@axe/domain/rules5e/casting-aside';
import { missingOf } from '@axe/domain/rules5e/divided-healing';
import { type HandOrder, handReach, prospectsOf, useBehind } from '@axe/domain/rules5e/hand';

/** Whose hand a potion goes to somebody by, and what they do for it. */
export interface Pouring {
  readonly by: Fighter;
  readonly order: HandOrder;
}

/**
 * How somebody has a potion out of the pouch with no fight on: they drink it themselves, or where they are not up to
 * that, whoever of their side is the nearest who can goes to them and pours it into them. Null for what is there for
 * nobody to drink, and for one known to heal alone where they lack nothing.
 */
export function potionFor(battle: Battle, who: Fighter, id: string): Pouring | null {
  const { grid } = battle.ground;
  const isUp = (one: Fighter): boolean => mayActAside(battle, one) && canAct(one);
  const others = battle.fighters.filter((one) => one !== who && homeOf(one) === homeOf(who) && isUp(one));
  const nearest = others.sort((a, b) => feetBetween(grid, a, who) - feetBetween(grid, b, who));
  for (const by of isUp(who) ? [who] : nearest) {
    const use = asideUsesOf(battle, by).find(({ sort, name, isReady }) => sort === 'item' && name === id && isReady);
    const [at, fresh] = atLeisure(battle, by);
    const action = use && useBehind(at, fresh, use.key)?.action;
    if (!use || use.asks === 'place') return null;
    if (action?.kind === 'heal' && !action.unknown && missingOf(who) < 1) return null;
    if (by === who) return { by, order: { key: use.key, targets: [who.id] } };
    const found = prospectsOf(at, fresh, use.key, handReach(at, fresh)).find((one) => one.who === who.id);
    if (found) return { by, order: { key: use.key, targets: [who.id], ...(found.feet > 0 ? { to: found.from } : {}) } };
  }
  return null;
}
