import { type AskOption, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Ability, HitEffect, SaveAsked } from '@axe/domain/rules5e/rules-data';

/** Letting every save one is asked for fail until its next turn, and going back to rolling them, by their names. */
const YIELD = 'Let Saves Fail';
const RESIST = 'Roll Saves Again';

/** Failing the one save one is asked for by its own side. */
const LETS: AskOption = { id: 'yields', name: 'Let the Save Fail' };

/** What a failed save may bring that nobody would take on of their own accord: harm, and what comes of that. */
const PLAIN_HARM: ReadonlySet<string> = new Set<keyof HitEffect>([
  'damage',
  'lessBy',
  'slays',
  'dusts',
  'freezes',
  'fells',
  'drops',
  'dies',
  'killsOfChallenge',
  'sparing',
  'drain',
  'maxHpDown',
  'maxHpKept',
  'maxHpAs',
]);

/** Whether the rules a fight goes by let anybody fail a save without rolling it: the newer ones do. */
export function mayYield({ edition }: Battle): boolean {
  return edition === '5.2.1';
}

/** The name of what one may do about its saves as things stand: let them fail, or roll them again. */
export function yieldingName({ yields }: Fighter): string {
  return yields ? RESIST : YIELD;
}

/** Has somebody let its saves fail until its next turn begins, or roll them again where it does already. */
export function turnYielding(battle: Battle, fighter: Fighter): Beat[] {
  if (!mayYield(battle)) return [];
  fighter.yields = fighter.yields ? undefined : true;
  return [{ is: 'resists', who: fighter.id, not: fighter.yields === true }];
}

/** Whether somebody lets every save it is asked for fail for now, with no roll. */
export function isYielding(battle: Battle, { yields }: Fighter): boolean {
  return mayYield(battle) && yields === true;
}

/** What is told of somebody that lets a save against something fail. */
export function yielded({ id }: Fighter, name: string, ability: Ability): Beat {
  return { is: 'yields', who: id, name, ability };
}

/** Whether somebody of a side knows that another lets its saves fail: one that fights along with it. */
export function isKnownToYield(battle: Battle, fighter: Fighter, by: string | undefined): boolean {
  if (!isYielding(battle, fighter)) return false;
  return battle.fighters.some(({ id, side }) => id === by && side === fighter.side);
}

/**
 * Whether somebody lets a save fail that one of its own side asks of it, asked where what comes of failing is more
 * than harm. One left to itself resists, and takes what does it good by another way (see `Spell.welcome`).
 */
export function givesIn(
  battle: Battle,
  target: Fighter,
  source: Fighter,
  { asked, name }: { readonly asked: readonly SaveAsked[]; readonly name: string }
): boolean {
  if (!mayYield(battle) || target.yields || target === source || target.side !== source.side) return false;
  if (!asked.some(({ fail = {} }) => Object.keys(fail).some((one) => !PLAIN_HARM.has(one)))) return false;
  const about = { is: 'yields', who: source.id, at: target.id, name, ability: asked[0].save } as const;
  return decides(battle, target, about, LETS, () => false);
}
