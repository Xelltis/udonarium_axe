import { type BrokenRest, goesOnResting, readBrokenRest, restLeft, strained } from '@axe/domain/adventure/broken-rest';
import { parsed, recordOf } from '@axe/domain/adventure/run-text';
import type { Away } from '@axe/domain/rules5e/exposure';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/**
 * The time in the story of an adventure: what its party does takes as long as the rules say it does, and a
 * long rest is had no sooner after the last than they allow.
 *
 * It is counted in seconds from the midnight before the first day, as the run keeps it in `storyTime`.
 */

export const HOUR_S = 3600;
export const DAY_S = 24 * HOUR_S;
/** When an adventure begins on its first day: eight in the morning, as a room's clock begins. */
export const RUN_DAWN_S = 8 * HOUR_S;
export const LONG_REST_S = 8 * HOUR_S;
/** A round of a fight. */
export const ROUND_S = 6;
/** Seeing to a trap or opening something: about as long as checking a door for traps takes, by SRD 5.1. */
export const HANDLING_S = 60;
/** The die of hours after which one who lies fallen, and steady, comes round with a hit point. */
export const WAKE_DIE = 4;
/** The die rolled as a long rest begins, on whose 1 a band that is about comes upon the party. */
export const WANDER_DIE = 6;
/** The die of the hour of a long rest in which such a band comes. */
export const WANDER_HOUR_DIE = 8;

export interface RunTime {
  /** The seconds since the midnight before the first day. */
  readonly now: number;
  /** When the last long rest began; none before the first. */
  readonly longBegan?: number;
  /** When the last long rest was finished; none before the first. */
  readonly longEnded?: number;
  /** The long rest that was broken off last, where it was neither gone on with nor begun anew since. */
  readonly broken?: BrokenRest;
  /** When each of the party who lies fallen comes round, by their marks. */
  readonly wakes: Readonly<Record<string, number>>;
}

/** Why the party may not rest now, or null where it may. */
export type RestBar = 'fight' | 'foesInSight';

/** The time of an adventure that has just begun. */
export const FRESH_RUN_TIME: RunTime = { now: RUN_DAWN_S, wakes: {} };

/**
 * Reads the time of an adventure. Text that is missing or cannot be read, as from a save made before the
 * time was kept, is one that has just begun; a time that is not a count of seconds is left out.
 */
export function readRunTime(raw: unknown): RunTime {
  const read = recordOf(parsed(raw));
  const now = secondsOf(read['now']);
  if (now === undefined) return FRESH_RUN_TIME;
  const longBegan = secondsOf(read['longBegan']);
  const longEnded = secondsOf(read['longEnded']);
  const broken = readBrokenRest(read['broken']);
  const wakes: Record<string, number> = {};
  for (const [mark, at] of Object.entries(recordOf(read['wakes']))) {
    const seconds = secondsOf(at);
    if (seconds !== undefined) wakes[mark] = seconds;
  }
  return {
    now,
    ...(longBegan === undefined ? {} : { longBegan }),
    ...(longEnded === undefined ? {} : { longEnded }),
    ...(broken === undefined ? {} : { broken }),
    wakes,
  };
}

/** Writes the time of an adventure as the run keeps it. */
export function writeRunTime(time: RunTime): string {
  return JSON.stringify(time);
}

/** The day of the story a time falls on, counted from 1, the minutes past its midnight, and the hour as a clock shows it. */
export function dayOf(seconds: number): { readonly day: number; readonly minutes: number; readonly time: string } {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor((whole % DAY_S) / 60);
  return {
    day: Math.floor(whole / DAY_S) + 1,
    minutes,
    time: `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`,
  };
}

/**
 * How long the party has to wait before it may begin a long rest: by SRD 5.2.1, sixteen hours after the
 * last was finished; by 5.1, which allows the benefit of one a day, a day after the last was begun.
 */
export function longRestWait(time: RunTime, edition: RulesEdition): number {
  const from =
    edition === '5.1'
      ? time.longBegan === undefined
        ? -Infinity
        : time.longBegan + DAY_S
      : time.longEnded === undefined
        ? -Infinity
        : time.longEnded + DAY_S - LONG_REST_S;
  return Math.max(0, from - time.now);
}

/** The long rest a party would have now. */
export interface NightAhead {
  /** How long it has to wait before that may begin, in seconds. */
  readonly wait: number;
  /** How long it takes, in seconds. */
  readonly left: number;
  /** The one that was broken off, where that is gone on with. */
  readonly going?: BrokenRest;
}

/** The long rest a party would have now: one that was broken off gone on with at once, or else a whole one. */
export function nightAhead(time: RunTime, edition: RulesEdition): NightAhead {
  const { broken } = time;
  if (goesOnResting(broken, edition)) return { wait: 0, left: restLeft(broken, edition), going: broken };
  return { wait: longRestWait(time, edition), left: LONG_REST_S };
}

/** Why the party may not rest now: not while it fights, nor while a foe is in its sight. */
export function restBarOf({ fighting, foesInSight }: { fighting: boolean; foesInSight: boolean }): RestBar | null {
  if (fighting) return 'fight';
  return foesInSight ? 'foesInSight' : null;
}

/**
 * What the party does as time goes by: whether it rests, or has fought all the while, and whether it is away from the
 * place it is in: lodged somewhere, with all it needs to eat and to drink, or abroad.
 */
export interface TimeSpent {
  readonly rests?: boolean;
  readonly fought?: boolean;
  readonly away?: Away;
}

/**
 * The time some seconds on, with who has come round by then. Whatever is no rest counts against a long rest that was
 * broken off (see `BrokenRest`).
 */
export function timeOn(
  time: RunTime,
  seconds: number,
  { rests = false, fought = false }: TimeSpent = {}
): { readonly time: RunTime; readonly woken: string[] } {
  const now = time.now + Math.max(0, seconds);
  const woken = Object.keys(time.wakes).filter((mark) => time.wakes[mark] <= now);
  const wakes = Object.fromEntries(Object.entries(time.wakes).filter(([, at]) => at > now));
  const broken = time.broken && !rests ? strained(time.broken, Math.max(0, seconds), fought) : time.broken;
  return { time: { ...time, now, ...(broken ? { broken } : {}), wakes }, woken };
}

function secondsOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}
