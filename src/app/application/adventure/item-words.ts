import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { ItemStore, LastCharge } from '@axe/domain/rules5e/item-stores';

const GROUP = 'feature.dungeonRun.rules.store';
const HOURS_A_DAY = 24;
const SECONDS_A_MINUTE = 60;

/**
 * How often something magic does what it does and when it can again, in a few words: how much there is in its store, how
 * much of that comes back and when, and what may come of the last of it being spent. `nameOf` tells what it may turn
 * into then.
 */
export function storeLine(t: TranslateFn, store: ItemStore, nameOf: (id: string) => string): string {
  const { most, charges, hitPoints, minutes, last } = store;
  const holds = hitPoints ? 'hitPoints' : charges ? 'charges' : minutes ? 'minutes' : most === 1 ? 'use' : 'uses';
  const back = [backOf(t, store), last ? lastOf(t, last, nameOf) : ''].filter((one) => one !== '');
  return t(`${GROUP}.line`, {
    holds: t(`${GROUP}.${holds}`, { most }),
    back: back.join(t('feature.dungeonRun.rules.comma')),
  });
}

function backOf(
  t: TranslateFn,
  { back, hours = `${HOURS_A_DAY}`, each = SECONDS_A_MINUTE, from = 'use', dice, minutes }: ItemStore
): string {
  if (back === 'steady') return t(`${GROUP}.steady`, { minutes: each / SECONDS_A_MINUTE });
  const count = dice === undefined ? t(`${GROUP}.all`) : t(`${GROUP}.${minutes ? 'someMinutes' : 'some'}`, { dice });
  if (back === 'hours') {
    const days = Number(hours) / HOURS_A_DAY;
    const inDays = Number.isInteger(days) && days > 1;
    return t(`${GROUP}.${inDays ? 'days' : 'hours'}.${from}`, { hours, days });
  }
  return t(`${GROUP}.${back}`, { count, hours });
}

function lastOf(t: TranslateFn, { breaks, regains, always }: LastCharge, nameOf: (id: string) => string): string {
  if (always) return t(`${GROUP}.crumbles`);
  const isInto = breaks !== undefined && breaks !== 'gone' && breaks !== 'plain';
  const ends = [
    breaks === undefined
      ? ''
      : t(`${GROUP}.breaks.${isInto ? 'into' : breaks}`, isInto ? { what: nameOf(breaks) } : {}),
    regains === undefined ? '' : t(`${GROUP}.regains`, { dice: regains }),
  ].filter((one) => one !== '');
  return ends.length > 0 ? t(`${GROUP}.last`, { ends: ends.join(t('feature.dungeonRun.rules.comma')) }) : '';
}
