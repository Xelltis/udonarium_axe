import { type AskAbout, type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';

/** What somebody says once for a whole fight about something it would be asked about again and again. */
export type StandingWord = 'always' | 'never';

/** Doing it every time there is a chance to, and doing it no more, for as long as the fight goes on. */
export const EVERY_TIME: AskOption = { id: 'always', name: 'Every Time in This Fight' };
export const NOT_AGAIN: AskOption = { id: 'never', name: 'Not Again in This Fight' };

/** Whether there is a fight on, for a word to stand till it is over. */
function mayStand({ leisure }: Battle): boolean {
  return leisure !== true;
}

function letStand(fighter: Fighter, name: string, word: StandingWord): void {
  fighter.words = { ...fighter.words, [name]: word };
}

/**
 * What somebody does out of what they may (see `decide`), where they are asked so often that they may say once for all
 * the fight that they do none of it, by the `name` that goes by.
 */
export function decideTillNever(
  battle: Battle,
  fighter: Fighter,
  name: string,
  about: AskAbout,
  options: readonly AskOption[],
  itself: () => string
): string {
  if (fighter.words?.[name] === 'never') return PASS;
  const pick = decide(battle, fighter, about, mayStand(battle) ? [...options, NOT_AGAIN] : options, itself);
  if (pick !== NOT_AGAIN.id) return pick;
  letStand(fighter, name, 'never');
  return PASS;
}

/**
 * Whether somebody does the one thing they may (see `decides`), where they are asked so often that they may say once
 * for all the fight that they do it every time, or never.
 */
export function decidesEachTime(
  battle: Battle,
  fighter: Fighter,
  about: AskAbout,
  option: AskOption,
  itself: () => boolean
): boolean {
  if (fighter.words?.[option.id] === 'always') return true;
  const options = mayStand(battle) ? [option, EVERY_TIME] : [option];
  const pick = decideTillNever(battle, fighter, option.id, about, options, () => (itself() ? option.id : PASS));
  if (pick === EVERY_TIME.id) letStand(fighter, option.id, 'always');
  return pick !== PASS;
}
