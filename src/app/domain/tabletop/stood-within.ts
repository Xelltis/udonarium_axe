import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import type { DrawnBlock } from '@axe/domain/tabletop/drawn-block';

/**
 * The models that are a floor of their own with things on it, by their names, and how high that floor lies as a share of
 * all their height: whoever steps onto one stands among what is on it, and not on top of that.
 */
const FLOOR_SHARE: Readonly<Record<string, number>> = {
  prop_tatamiCounter: 0.33,
  prop_bathPool: 0.61,
  prop_vineBridge: 0.19,
};

/** How high the floor of a block lies that is stood on lower than it is high, as a share of its height; null for any other. */
export function floorShareOf({ modelIdentifier }: Pick<DrawnBlock, 'modelIdentifier'>): number | null {
  if (!modelIdentifier) return null;
  return FLOOR_SHARE[bundledMapModelName(modelIdentifier) ?? modelIdentifier] ?? null;
}
