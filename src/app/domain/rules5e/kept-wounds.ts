import type { Fighter } from '@axe/domain/rules5e/battle';

/**
 * Wounds that nothing but rest closes: the hit points somebody lost to what leaves such (see `AttackAction.seals`) come
 * back to them by a short or a long rest alone, and by no magic, no potion and no regenerating. How many those are is
 * told of each thing that took some by itself, on the one it took them from.
 */

/** How many of the hit points somebody lost come back to them by rest alone. */
export function sealedOf({ effects }: Pick<Fighter, 'effects'>): number {
  return effects.reduce((sum, { boon }) => sum + (boon?.sealed ?? 0), 0);
}

/** The most hit points anything but a rest may bring somebody back to. */
export function healableTo(fighter: Pick<Fighter, 'effects' | 'maxHp'>): number {
  return fighter.maxHp - sealedOf(fighter);
}

/** Has so many of the hit points somebody lost come back to them by rest alone, having been taken by something so. */
export function seal(
  target: Fighter,
  amount: number,
  { name, by }: { readonly name: string; readonly by: string }
): void {
  if (amount < 1) return;
  const had = target.effects.find((one) => one.name === name && one.from === by && one.boon?.sealed !== undefined);
  if (had?.boon) had.boon = { ...had.boon, sealed: (had.boon.sealed ?? 0) + amount };
  else target.effects.push({ name, from: by, until: 'cured', boon: { sealed: amount } });
}

/** Takes so many hit points a rest gave somebody back off those that only one does. */
export function unseal(fighter: Fighter, regained: number): void {
  let left = regained;
  for (const one of fighter.effects) {
    const { sealed } = one.boon ?? {};
    if (!sealed) continue;
    const eased = Math.min(sealed, left);
    left -= eased;
    one.boon = { ...one.boon, sealed: sealed - eased };
  }
  fighter.effects = fighter.effects.filter(({ boon }) => boon?.sealed !== 0);
}
