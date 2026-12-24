import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { sicknessesOn } from '@axe/domain/rules5e/sick-with';

/**
 * Getting well by days of nothing but that, by the older rules: after each three of them a save, and with that made
 * something that keeps one from regaining hit points is over, or it is the easier for a day to fight a sickness off. No
 * poison lasts as long as that.
 */

/** What of the two somebody is after. */
export const MENDS = ['vigour', 'sickness'] as const;
export type MendWay = (typeof MENDS)[number];

/** How many days it takes each time. */
export const MEND_DAYS = 3;
const MEND_DC = 15;

/** What the save goes by. */
export const CONVALESCENCE: HouseName = 'convalescence';

/** What getting well may help somebody over as it is. */
export function mendsFor(fighter: Fighter): MendWay[] {
  const { effects } = fighter;
  return [
    ...(effects.some(({ boon }) => boon?.unhealed) ? (['vigour'] as const) : []),
    ...(sicknessesOn(fighter).length > 0 ? (['sickness'] as const) : []),
  ];
}

/** Has somebody have had its days of getting well, and be the better for them where it makes its save. */
export function convalesce(battle: Battle, who: Fighter, way: MendWay, draw: Draw): Beat[] {
  if (who.dead || !mendsFor(who).includes(way)) return [];
  const { beat, made } = rollSave(battle, who, 'con', MEND_DC, { name: CONVALESCENCE, by: undefined }, draw);
  if (!made) return [beat];
  if (way === 'vigour') {
    const [first] = who.effects.filter(({ boon }) => boon?.unhealed);
    return [beat, ...dropEffects(who, (one) => one === first)];
  }
  const [sick] = sicknessesOn(who);
  sick.sick = { ...sick.sick, helped: ROUNDS_A_DAY };
  return [beat, { is: 'sickness', who: who.id, name: sick.name, stage: 'rested' }];
}
