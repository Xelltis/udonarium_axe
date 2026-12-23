import { recordOf } from '@axe/domain/adventure/run-text';
import { DAY_S, HOUR_S } from '@axe/domain/adventure/run-time';
import { type Battle, type Beat, boonsOf, type Fighter } from '@axe/domain/rules5e/battle';
import { tire } from '@axe/domain/rules5e/exposure';
import { bearWorn } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * How long a party has been on its feet in a day, by both books: past eight hours each more is tried by a save against
 * a level of exhaustion, the harder the more there were.
 */

export const FORCED_MARCH: HouseName = 'forced-march';

/** The hours in a day nobody tires of walking in, and what a save in the next is against, less that one. */
const HOURS_A_DAY = 8;
const MARCH_DC = 10;

/** What a party has walked since its day began: the time of the story then, and the seconds. */
export interface March {
  readonly began: number;
  readonly walked: number;
}

/** Reads how far a day of walking has come, or nothing where it says too little. */
export function readMarch(raw: unknown): March | undefined {
  const { began, walked } = recordOf(raw);
  const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  return isTime(began) && isTime(walked) && walked > 0 ? { began, walked } : undefined;
}

/**
 * A day of walking so many seconds on, and which hours of it past the eighth are over by that: the first of them told
 * as 1. A day of it is over with a long rest, or a day after it began.
 */
export function marchOn(march: March | undefined, now: number, seconds: number): { march: March; past: number[] } {
  const day = march && now - march.began < DAY_S ? march : { began: now, walked: 0 };
  const walked = day.walked + seconds;
  const hoursIn = (spent: number): number => Math.max(0, Math.floor(spent / HOUR_S) - HOURS_A_DAY);
  const [before, after] = [hoursIn(day.walked), hoursIn(walked)];
  return { march: { ...day, walked }, past: Array.from({ length: after - before }, (_, nth) => before + nth + 1) };
}

/** How many hours a day somebody goes on their way before that tires them. */
function hoursADayOf(one: Fighter): number {
  return Math.max(HOURS_A_DAY, ...boonsOf(one).map(({ hoursADay = 0 }) => hoursADay));
}

/**
 * Has each of those who walked bear the hours past the eighth that are over (see {@link marchOn}), but for those of them
 * that do not tire them yet.
 */
export function bearMarch(battle: Battle, walkers: readonly Fighter[], past: readonly number[], draw: Draw): Beat[] {
  return past.flatMap((hour) =>
    walkers.flatMap((one) =>
      one.dead || hour + HOURS_A_DAY <= hoursADayOf(one)
        ? []
        : [
            ...tire(battle, one, MARCH_DC + hour, { name: FORCED_MARCH, by: undefined, brings: ['exhaustion'] }, draw),
            ...bearWorn(battle, one, draw),
          ]
    )
  );
}

/** How many times over an hour of walking counts towards a day of it: twice high up, by the newer rules. */
export function weightOfHours({ edition, clime }: Pick<Battle, 'edition' | 'clime'>): number {
  return edition === '5.2.1' && clime?.heights ? 2 : 1;
}
