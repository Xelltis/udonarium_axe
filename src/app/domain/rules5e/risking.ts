import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { inflict } from '@axe/domain/rules5e/harm';
import { breakItem } from '@axe/domain/rules5e/item-charges';
import { wholeOfPart } from '@axe/domain/rules5e/item-stores';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** Whether what a thing does breaks it, by the d100 thrown for that, and what comes of that to whoever did it. */
export interface Risked {
  readonly beats: Beat[];
  readonly isBroken: boolean;
}

const UNRISKED: Risked = { beats: [], isBroken: false };

/**
 * Rolls for whether a thing breaks by being used (see `ActionBase.risks`), its use counted already: one that is the
 * likelier to for each time since it filled again is safe the first time, and one that harms whoever it breaks in the
 * hands of does so.
 */
export function risk(battle: Battle, fighter: Fighter, action: CreatureAction, draw: Draw): Risked {
  const { risks, name, pool = name } = action;
  if (!risks) return UNRISKED;
  const times = risks.each ? Math.max(0, (fighter.used[pool] ?? 0) - 1) : 1;
  const chance = risks.chance * times;
  if (chance < 1) return UNRISKED;
  const face = rollDie(100, draw);
  const isBroken = face <= chance;
  const told: Beat = { is: 'risks', who: fighter.id, name: pool, face, chance, ...(isBroken ? { isBroken } : {}) };
  if (!isBroken) return { beats: [told], isBroken };
  const thing = wholeOfPart(pool).id;
  const harm = risks.harm
    ? inflict(
        battle,
        fighter,
        fighter,
        { damage: [risks.harm] },
        { name: thing, by: fighter.id },
        { magical: true },
        draw
      )
    : [];
  return { beats: [told, ...harm, ...breakItem(battle, fighter, thing, 'gone')], isBroken };
}
