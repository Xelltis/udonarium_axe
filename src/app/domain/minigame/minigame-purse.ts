/** The points a browser starts with, and comes back to once it has nothing left. */
export const MINIGAME_STARTING_POINTS = 1000;

/** How many settled bets a purse remembers, the newest kept. */
export const MINIGAME_SETTLED_MEMORY = 20;

/**
 * The points this browser plays the room's games of chance with, every game alike, and the bets it
 * has settled already, so that none is settled twice: as when the page is opened in a second tab, or
 * what this seat wrote comes back.
 */
export interface MinigamePurse {
  readonly points: number;
  /** The bets settled, newest first, each by the key its game settles it under. */
  readonly settled: readonly string[];
}

/** The purse a browser starts with. */
export const FRESH_PURSE: MinigamePurse = { points: MINIGAME_STARTING_POINTS, settled: [] };

/**
 * Reads a purse as {@link writePurse} writes it; a fresh one for nothing or what is not one, and
 * no points below nothing nor part of a point.
 */
export function readPurse(text: unknown): MinigamePurse {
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
    ? record['s'].filter((key): key is string => typeof key === 'string' && key.length > 0)
    : [];
  return { points: Math.max(0, Math.floor(points)), settled: settled.slice(0, MINIGAME_SETTLED_MEMORY) };
}

/** Writes a purse the way {@link readPurse} reads it. */
export function writePurse(purse: MinigamePurse): string {
  return JSON.stringify({ p: purse.points, s: purse.settled });
}

/** Whether a purse has settled a bet already. */
export function hasSettled(purse: MinigamePurse, key: string): boolean {
  return purse.settled.includes(key);
}

/** A purse with a bet remembered as settled, the oldest let go past {@link MINIGAME_SETTLED_MEMORY}. */
export function rememberSettled(purse: MinigamePurse, key: string): MinigamePurse {
  if (hasSettled(purse, key)) return purse;
  return { ...purse, settled: [key, ...purse.settled].slice(0, MINIGAME_SETTLED_MEMORY) };
}

/**
 * The purse once a bet of points is settled, with what the points went from and to, or null where
 * that bet was settled already. The points never go below nothing.
 */
export function settlePoints(
  purse: MinigamePurse,
  key: string,
  payout: number
): { readonly purse: MinigamePurse; readonly from: number; readonly to: number } | null {
  if (hasSettled(purse, key)) return null;
  const from = purse.points;
  const to = Math.max(0, from + Math.trunc(payout));
  return { purse: rememberSettled({ ...purse, points: to }, key), from, to };
}

/** The purse given its starting points back, which it is only once it has none left. */
export function refillPurse(purse: MinigamePurse): MinigamePurse {
  return purse.points > 0 ? purse : { ...purse, points: MINIGAME_STARTING_POINTS };
}
