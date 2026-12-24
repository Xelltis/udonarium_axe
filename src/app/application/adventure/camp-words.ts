import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { Work } from '@axe/domain/adventure/downtime';
import { COPPER_A_GOLD } from '@axe/domain/adventure/run-pouch';
import type { Making } from '@axe/domain/rules5e/crafting';
import type { Country } from '@axe/domain/rules5e/journeys';
import type { Living } from '@axe/domain/rules5e/living';
import { isTool } from '@axe/domain/rules5e/proficiencies';
import type { TravelPace } from '@axe/domain/rules5e/travel-pace';
import { magicWare } from '@axe/domain/rules5e/wares';

const GROUP = 'feature.dungeonRun.camp';
const TONGUE = 'feature.dungeonRun.sheet.tongue';

/** How well somebody lives between adventures, as it is called. */
export function livingWords(t: TranslateFn, living: Living): string {
  return t(`${GROUP}.living.${living}`);
}

/** What is made or learnt by days given to it, by its own name. */
export function workedOn(t: TranslateFn, words: RulesWords, { kind, what, making }: Work): string {
  if (making) return words.ware(wareMade(making));
  if (kind !== 'learn') return '';
  return isTool(what) ? words.skill(what) : t(`${TONGUE}.${what}`);
}

/** What something made goes by in a shop. */
function wareMade({ id, as }: Making): string {
  return as === 'item' ? magicWare(id) : id;
}

/**
 * What somebody may give its days to, as it is offered: with the days it takes, what it costs, and how likely it is that
 * what it is made of is there.
 */
export function workOffered(t: TranslateFn, words: RulesWords, work: Work): string {
  const { kind, what, days, cost, daily, making } = work;
  const made = making && words.wares(wareMade(making), making.count);
  const name = made || workedOn(t, words, work) || t(`${GROUP}.work.${kind === 'mend' ? `mend.${what}` : kind}`);
  if (daily > 0) return t(`${GROUP}.takesDaily`, { work: name, days, cost: daily / COPPER_A_GOLD });
  const { chance } = making ?? {};
  if (chance !== undefined) return t(`${GROUP}.takesSought`, { work: name, days, cost: cost / COPPER_A_GOLD, chance });
  return cost > 0 ? t(`${GROUP}.takes`, { work: name, days, cost: cost / COPPER_A_GOLD }) : name;
}

/** What a kind of country to travel over is called. */
export function countryWords(t: TranslateFn, country: Country): string {
  return t(`${GROUP}.country.${country}`);
}

/** What a pace to go about at is called. */
export function paceWords(t: TranslateFn, pace: TravelPace): string {
  return t(`${GROUP}.pace.${pace}`);
}
