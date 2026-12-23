import { chanceOfCheck, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type AskAbout, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, takeReaction } from '@axe/domain/rules5e/battle';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { isInWater } from '@axe/domain/rules5e/immersion';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What going into the water head or feet first is told as, as the books give it no name. */
export const BREAKS_SURFACE: HouseName = 'break-surface';
const DC = 15;
const WAYS = [
  { ability: 'str', skill: 'athletics' },
  { ability: 'dex', skill: 'acrobatics' },
] as const;

/**
 * How much less a fall into water harms somebody that uses its reaction to go in head or feet first, by the newer
 * rules, and the telling of it: half where the check that takes comes off, made with whichever of athletics and
 * acrobatics it is the better at. One left to itself always tries.
 */
export function breakSurface(battle: Battle, one: Fighter, dealt: number, draw: Draw): { off: number; beats: Beat[] } {
  const none = { off: 0, beats: [] };
  if (battle.edition === '5.1' || dealt < 1 || !canReact(one) || !isInWater(battle, one)) return none;
  const about: AskAbout = { is: 'damage', who: one.id, at: one.id, name: 'falling', total: dealt };
  const option = { id: BREAKS_SURFACE, name: BREAKS_SURFACE, reaction: true };
  if (!decides(battle, one, about, option, () => true)) return none;
  takeReaction(one);
  const chanceOf = (way: (typeof WAYS)[number]): number => chanceOfCheck(battle, one, way, DC);
  const [first, second] = WAYS;
  const { ability, skill } = chanceOf(second) > chanceOf(first) ? second : first;
  const roll = rollCheck(battle, one, { ability, skill, dc: DC, name: BREAKS_SURFACE }, draw);
  const made = roll.total >= DC;
  return {
    off: made ? Math.ceil(dealt / 2) : 0,
    beats: [
      { is: 'use', who: one.id, name: BREAKS_SURFACE, as: 'reaction', targets: [one.id] },
      { is: 'save', who: one.id, name: BREAKS_SURFACE, ability, dc: DC, roll, made, check: true },
    ],
  };
}
