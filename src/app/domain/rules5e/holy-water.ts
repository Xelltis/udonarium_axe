import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';

/** Ends what holy water emptied on somebody washes off it (see `ConditionGiven.washes`), with what goes with that. */
export function washWithHolyWater(target: Fighter): Beat[] {
  return dropEffects(target, ({ washes }) => washes === true);
}
