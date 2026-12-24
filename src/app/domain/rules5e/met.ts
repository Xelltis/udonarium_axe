import { type Battle, type Fighter, homeOf, isHere, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee } from '@axe/domain/rules5e/conditions';

/** How near one has to have seen a creature once to know its kind up close, in feet. */
const UP_CLOSE_FEET = 30;

/** Whom one has seen up close since the adventure began: the kinds they are of, and those still about by their ids. */
export interface Met {
  readonly kinds: readonly string[];
  readonly ones: readonly string[];
}

/**
 * Has everybody of the party come to know whomever they see up close now, for what finds a creature known to its caster
 * (see `seekWaysOf`), and answers whether that was anybody new to any of them.
 */
export function noteMet({ fighters, about = [], ...battle }: Battle): boolean {
  const all = [...fighters, ...about];
  const { grid } = battle.ground;
  const strangers = all.filter((one) => homeOf(one) !== 'party' && isHere(one));
  const isMet = (one: Fighter, other: Fighter): boolean =>
    one.met?.ones.includes(other.id) !== true &&
    feetBetween(grid, one, other) <= UP_CLOSE_FEET &&
    canSee({ ...battle, fighters, about }, one, other);
  let isAny = false;
  for (const one of fighters) {
    if (homeOf(one) !== 'party' || !isUp(one)) continue;
    const met = strangers.filter((other) => isMet(one, other));
    if (met.length < 1) continue;
    const { kinds = [], ones = [] } = one.met ?? {};
    one.met = {
      kinds: [...new Set([...kinds, ...met.map(({ creature }) => creature.id)])],
      ones: [...ones.filter((id) => strangers.some((other) => other.id === id)), ...met.map(({ id }) => id)],
    };
    isAny = true;
  }
  return isAny;
}
