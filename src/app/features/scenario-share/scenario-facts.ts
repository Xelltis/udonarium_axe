import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { ScenarioAbout } from '@axe/domain/scenario-share/scenario-about';

const MINUTES_OF_HOUR = 60;

/** How many play a scenario besides its game master, in words; empty where it is not said. */
export function playersWords({ players }: ScenarioAbout, t: TranslateFn): string {
  return players ? counted('people', players.min, players.max, t) : '';
}

/** About how long a scenario takes, in minutes under an hour and in half hours from there; empty where it is not said. */
export function timeWords({ minutes }: ScenarioAbout, t: TranslateFn): string {
  if (!minutes) return '';
  if (minutes.min < MINUTES_OF_HOUR) return counted('minutes', minutes.min, minutes.max, t);
  const hours = (count: number): number => Math.round((count / MINUTES_OF_HOUR) * 2) / 2;
  return counted('hours', hours(minutes.min), hours(minutes.max), t);
}

function counted(unit: 'people' | 'hours' | 'minutes', min: number, max: number, t: TranslateFn): string {
  const count = min === max ? `${min}` : t('feature.scenarioShare.span', { min, max });
  return t(`feature.scenarioShare.${unit}`, { count });
}
