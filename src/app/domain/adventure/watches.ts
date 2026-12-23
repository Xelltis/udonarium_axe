import { recordOf } from '@axe/domain/adventure/run-text';
import { type Repose, TRANCE_HOURS } from '@axe/domain/rules5e/slumber';

const HOUR_S = 3600;
/** How many hours of a long rest somebody may spend on light activity, as standing watch is, and still have it. */
export const WATCH_HOURS = 2;
/** How many watches there are to a long rest, each as long as one may stand. */
export const WATCHES = 4;
/** What somebody has chosen who stands no watch. */
export const SLEEPS_THROUGH = -1;

/** Which of the watches of a night each of the party has chosen to stand, by their marks, from 0. */
export type WatchesChosen = Readonly<Record<string, number>>;

/** One of a party lying down to a long rest, and how it spends the night. */
export interface Camper {
  readonly mark: string;
  readonly repose: Repose;
  /** Whether it is one of those who are told off for a watch where they have chosen none. */
  readonly serves: boolean;
}

/** Whether somebody is up at a watch by itself, needing no sleep, or none any more by then. */
function isUpAt({ repose }: Camper, watch: number): boolean {
  return repose === 'wakes' || (repose === 'trances' && watch * WATCH_HOURS >= TRANCE_HOURS);
}

/**
 * Who stands each watch of a night, by their marks: those who sleep one watch at the most, as more of it would cost
 * them the rest, and those who need no sleep, or none any more, all that is left of it. Whoever has chosen a watch
 * stands that one, and each of the others the one with the fewest on it, the first of such.
 */
export function watchesOf(campers: readonly Camper[], chosen: WatchesChosen = {}): string[][] {
  const watches = Array.from({ length: WATCHES }, (_, watch) =>
    campers.filter((one) => isUpAt(one, watch)).map(({ mark }) => mark)
  );
  const sleepers = campers.filter(({ repose }) => repose !== 'wakes');
  for (const { mark } of sleepers) {
    const watch = chosen[mark];
    if (watch !== undefined && watch !== SLEEPS_THROUGH && !watches[watch].includes(mark)) watches[watch].push(mark);
  }
  for (const { mark, repose, serves } of sleepers) {
    if (!serves || chosen[mark] !== undefined || repose === 'trances') continue;
    const fewest = Math.min(...watches.map(({ length }) => length));
    if (fewest > 0) break;
    watches[watches.findIndex(({ length }) => length === fewest)].push(mark);
  }
  return watches;
}

/**
 * How many hours of its trance somebody who lies in one has had so many seconds into a night: all of them but those of
 * a watch it chose to stand before it was over.
 */
export function hoursTranced(mark: string, seconds: number, chosen: WatchesChosen = {}): number {
  const hours = seconds / HOUR_S;
  const watch = chosen[mark];
  if (watch === undefined || watch < 0 || watch * WATCH_HOURS >= TRANCE_HOURS) return hours;
  const from = watch * WATCH_HOURS;
  return hours - Math.min(WATCH_HOURS, Math.max(0, hours - from));
}

/** Which watch of a night the time so many seconds into it falls into, the last of them for any past it. */
export function watchAt(seconds: number): number {
  return Math.min(WATCHES - 1, Math.max(0, Math.floor(seconds / HOUR_S / WATCH_HOURS)));
}

/** Those of a party who sleep so many seconds into a night: whoever sleeps at all and stands no watch then. */
export function asleepAt(campers: readonly Camper[], seconds: number, chosen: WatchesChosen = {}): string[] {
  const watch = watchesOf(campers, chosen)[watchAt(seconds)];
  return campers.filter(({ mark, repose }) => repose === 'sleeps' && !watch.includes(mark)).map(({ mark }) => mark);
}

/** Reads the watches chosen, one that is none of a night left out. */
export function readWatches(raw: unknown): WatchesChosen {
  return Object.fromEntries(
    Object.entries(recordOf(raw)).filter(
      (one): one is [string, number] =>
        typeof one[1] === 'number' && Number.isInteger(one[1]) && one[1] >= SLEEPS_THROUGH && one[1] < WATCHES
    )
  );
}
