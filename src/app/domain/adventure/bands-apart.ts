import { type BattleGround, feetBetween, hasSight, reachOf } from '@axe/domain/rules5e/battle-ground';

/** The feet two bands are kept apart by the ways there are between them, and any door on those open. */
export const APART_FEET = 60;
/** The feet across which no two bands are to see each other. */
export const UNSEEN_FEET = 50;

/**
 * The cells too near to the foes of a band, or too plainly in sight of them, for another band to stand on.
 *
 * Each band is a fight of its own: two that stood within hearing or sight of one another would be fought as
 * one, and a floor of them would come one after the other without a breath between.
 */
export function cellsTooNear(ground: BattleGround, foes: readonly number[]): Set<number> {
  const near = new Set<number>();
  for (const at of foes) {
    const here = { at, span: 1 };
    const { feet } = reachOf(ground, { ...here, opens: true }, APART_FEET);
    for (let cell = 0; cell < feet.length; cell++) {
      if (near.has(cell)) continue;
      const there = { at: cell, span: 1 };
      const isInSight = () => feetBetween(ground.grid, here, there) <= UNSEEN_FEET && hasSight(ground, here, there);
      if (feet[cell] < APART_FEET || isInSight()) near.add(cell);
    }
  }
  return near;
}
