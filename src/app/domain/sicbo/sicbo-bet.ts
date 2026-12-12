import { type MinigameBet, readSettledFields, settledFields } from '@axe/domain/minigame/minigame-bet';
import { readStakeFields, stakeFields } from '@axe/domain/minigame/minigame-stake';
import {
  ALL_SICBO_THROWS,
  isSicboSpot,
  SICBO_SPOTS,
  type SicboDice,
  type SicboSpot,
  spotPayoutOf,
} from '@axe/domain/sicbo/sicbo-rules';

/** Points put on one spot of the layout. */
export interface SicboChip {
  readonly spot: SicboSpot;
  readonly amount: number;
}

/**
 * One seat's bet on one throw of sic bo (see `MinigameBet`): the points put on each spot, in the order
 * the layout lays the spots out, all staked out of the one stake.
 */
export interface SicboBet extends MinigameBet {
  readonly chips: readonly SicboChip[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * The chips laid out in the order of the layout, one for each spot with its points added up, and none
 * for a spot that is none or points that are not at least one.
 */
export function chipsOf(entries: Iterable<readonly [unknown, unknown]>): SicboChip[] {
  const put = new Map<SicboSpot, number>();
  for (const [spot, amount] of entries) {
    const points = finite(amount);
    if (!isSicboSpot(spot) || points === null || points < 1) continue;
    put.set(spot, (put.get(spot) ?? 0) + Math.floor(points));
  }
  return SICBO_SPOTS.filter((spot) => put.has(spot)).map((spot) => ({ spot, amount: put.get(spot)! }));
}

/**
 * Reads a bet from a cursor, or null where there is none or what is there is not a bet: no throw, or
 * no spot with at least one point on it.
 */
export function readBet(text: unknown): SicboBet | null {
  if (typeof text !== 'string' || text.length < 1) return null;
  let held: unknown;
  try {
    held = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(held)) return null;
  const round = typeof held['r'] === 'string' ? held['r'] : '';
  const chips = isRecord(held['p']) ? chipsOf(Object.entries(held['p'])) : [];
  if (round.length < 1 || chips.length < 1) return null;
  return { round, chips, stake: readStakeFields(held), ...readSettledFields(held) };
}

/** Writes a bet the way {@link readBet} reads it. */
export function writeBet(bet: SicboBet): string {
  return JSON.stringify({
    r: bet.round,
    p: Object.fromEntries(bet.chips.map((chip) => [chip.spot, chip.amount])),
    ...stakeFields(bet.stake),
    ...settledFields(bet),
  });
}

/** The points put down over every spot. */
export function stakedOf(chips: readonly SicboChip[]): number {
  return chips.reduce((sum, chip) => sum + chip.amount, 0);
}

/** What each chip comes to once the dice are known, in the order the chips are laid out. */
export function chipPayoutsOf(chips: readonly SicboChip[], dice: SicboDice): number[] {
  return chips.map((chip) => spotPayoutOf(chip.spot, chip.amount, dice));
}

/** What a bet comes to once the dice are known: what every spot gains or loses, added up. */
export function payoutOf(chips: readonly SicboChip[], dice: SicboDice): number {
  return chipPayoutsOf(chips, dice).reduce((sum, payout) => sum + payout, 0);
}

/**
 * The most a bet can come to and the least, over every throw the dice can make, and the first throw,
 * its faces from the lowest, that brings the most: what the seat sees before it stakes a character's
 * value. None of it where nothing is laid out.
 */
export function payoutRangeOf(chips: readonly SicboChip[]): {
  readonly best: number;
  readonly worst: number;
  readonly bestDice: SicboDice | null;
} {
  if (chips.length < 1) return { best: 0, worst: 0, bestDice: null };
  let best = Number.NEGATIVE_INFINITY;
  let worst = Number.POSITIVE_INFINITY;
  let bestDice: SicboDice | null = null;
  for (const dice of ALL_SICBO_THROWS) {
    const payout = payoutOf(chips, dice);
    if (payout > best) {
      best = payout;
      bestDice = dice;
    }
    worst = Math.min(worst, payout);
  }
  return { best, worst, bestDice };
}
