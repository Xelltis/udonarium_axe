import type { AdventureZone } from '@axe/domain/adventure/adventure-zone';
import { DAY_S, RUN_DAWN_S } from '@axe/domain/adventure/run-time';
import type { Clime } from '@axe/domain/rules5e/climate';

/** How warm it is where an adventure goes on: as its place is of itself, or as the seat that set it out had it. */
export const RUN_CLIMATES = ['place', 'mild', 'cold', 'heat'] as const;
export type RunClimate = (typeof RUN_CLIMATES)[number];

/** How high up it goes on: no higher than anybody lives, ten thousand feet up, or twenty thousand. */
export const RUN_ALTITUDES = ['low', 'high', 'highest'] as const;
export type RunAltitude = (typeof RUN_ALTITUDES)[number];

/** The days somebody spends high up before the air there is nothing out of the common to them. */
export const DAYS_TO_ACCLIMATE = 30;

/** What was settled on for the place of an adventure. */
export interface PlaceSettled {
  readonly climate: RunClimate;
  readonly altitude: RunAltitude;
  /** Whether there is no water about to fill a skin with. */
  readonly dry: boolean;
}

/**
 * What the place an adventure goes on in is like for those who are not at home there, by its zone and by what was
 * settled on for it, at a time of its story; nothing where it is no harder on anybody than others are. The party is used
 * to a height after a month at it, but never to the highest there are.
 */
export function climeOf(
  { climate, altitude, dry }: PlaceSettled,
  { clime }: Pick<AdventureZone, 'clime'>,
  now: number
): Clime | undefined {
  const isUsedToIt = altitude === 'high' && now - RUN_DAWN_S >= DAYS_TO_ACCLIMATE * DAY_S;
  const settled: Clime = {
    ...(climate === 'place' ? clime : {}),
    ...(climate === 'cold' ? { cold: true } : {}),
    ...(climate === 'heat' ? { heat: true } : {}),
    ...(altitude === 'low' || isUsedToIt ? {} : { heights: altitude === 'highest' ? 'highest' : true }),
    ...(dry ? { dry: true } : {}),
  };
  return Object.keys(settled).length > 0 ? settled : undefined;
}
