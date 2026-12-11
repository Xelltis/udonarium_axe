import { CHOHAN_STARTING_POINTS } from '@axe/domain/chohan/chohan-rules';

/** How many settled throws a purse remembers, the newest kept. */
export const CHOHAN_SETTLED_MEMORY = 20;

/**
 * The points this browser plays chō-han with, and the throws it has settled already, so that none
 * is settled twice: as when the page is opened in a second tab, or what this seat wrote comes back.
 */
export interface ChohanPurse {
  readonly points: number;
  /** The rounds settled, newest first. */
  readonly settled: readonly string[];
}

/** The purse a browser starts with. */
export const FRESH_PURSE: ChohanPurse = { points: CHOHAN_STARTING_POINTS, settled: [] };

/**
 * Reads a purse as {@link writePurse} writes it; a fresh one for nothing or what is not one, and
 * no points below nothing nor part of a point.
 */
export function readPurse(text: unknown): ChohanPurse {
  if (typeof text !== 'string' || text.length < 1) return FRESH_PURSE;
  let held: unknown;
  try {
    held = JSON.parse(text);
  } catch {
    return FRESH_PURSE;
  }
  if (typeof held !== 'object' || held === null || Array.isArray(held)) return FRESH_PURSE;
  const record = held as Record<string, unknown>;
  const points = record['p'];
  if (typeof points !== 'number' || !Number.isFinite(points)) return FRESH_PURSE;
  const settled = Array.isArray(record['s'])
    ? record['s'].filter((round): round is string => typeof round === 'string' && round.length > 0)
    : [];
  return { points: Math.max(0, Math.floor(points)), settled: settled.slice(0, CHOHAN_SETTLED_MEMORY) };
}

/** Writes a purse the way {@link readPurse} reads it. */
export function writePurse(purse: ChohanPurse): string {
  return JSON.stringify({ p: purse.points, s: purse.settled });
}

/** Whether a purse has settled a round already. */
export function hasSettled(purse: ChohanPurse, round: string): boolean {
  return purse.settled.includes(round);
}

/** A purse with a round remembered as settled, the oldest let go past {@link CHOHAN_SETTLED_MEMORY}. */
export function rememberSettled(purse: ChohanPurse, round: string): ChohanPurse {
  if (hasSettled(purse, round)) return purse;
  return { ...purse, settled: [round, ...purse.settled].slice(0, CHOHAN_SETTLED_MEMORY) };
}

/**
 * The purse once a bet of points on a round is settled, with what the points went from and to, or
 * null where that round was settled already. The points never go below nothing.
 */
export function settlePoints(
  purse: ChohanPurse,
  round: string,
  payout: number
): { readonly purse: ChohanPurse; readonly from: number; readonly to: number } | null {
  if (hasSettled(purse, round)) return null;
  const from = purse.points;
  const to = Math.max(0, from + Math.trunc(payout));
  return { purse: rememberSettled({ ...purse, points: to }, round), from, to };
}

/** The purse given its starting points back, which it is only once it has none left. */
export function refillPurse(purse: ChohanPurse): ChohanPurse {
  return purse.points > 0 ? purse : { ...purse, points: CHOHAN_STARTING_POINTS };
}
