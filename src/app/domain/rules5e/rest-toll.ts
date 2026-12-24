import { wasteAtRest } from '@axe/domain/rules5e/ailing';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { castOut } from '@axe/domain/rules5e/demon-possession';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { sickAtRest } from '@axe/domain/rules5e/sicknesses';

/**
 * What the end of a long rest does about all that ails somebody: what wastes it away does so, its sicknesses are fought
 * off, and a demon that is in it may be cast out.
 */
export function tollOfRest(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  return [...wasteAtRest(battle, who, draw), ...sickAtRest(battle, who, draw), ...castOut(battle, who, draw)];
}
