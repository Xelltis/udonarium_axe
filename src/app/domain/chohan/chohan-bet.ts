import { ChohanSide } from '@axe/domain/chohan/chohan-rules';

/**
 * What a bet is staked out of: the points this browser keeps, or a number on a character's sheet.
 */
export type ChohanStake =
  { readonly kind: 'points' } | { readonly kind: 'item'; readonly character: string; readonly item: string };

/**
 * One seat's bet on one throw, as the seat writes it on its own cursor: which throw, which side, how
 * much and out of what. Once the throw is known and the seat has settled it, what the stake went from
 * and to, for the others to read, or that it came to nothing, its piece or item gone or no longer the
 * seat's to stake.
 */
export interface ChohanBet {
  readonly round: string;
  readonly side: ChohanSide;
  readonly amount: number;
  readonly stake: ChohanStake;
  readonly settled?: { readonly from: number; readonly to: number };
  readonly voided?: true;
}

const POINTS: ChohanStake = { kind: 'points' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Reads a bet from a cursor, or null where there is none or what is there is not a bet: no throw,
 * no side, or no amount of at least one.
 */
export function readBet(text: unknown): ChohanBet | null {
  if (typeof text !== 'string' || text.length < 1) return null;
  let held: unknown;
  try {
    held = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(held)) return null;
  const round = typeof held['r'] === 'string' ? held['r'] : '';
  const side = held['s'] === 'cho' || held['s'] === 'han' ? held['s'] : null;
  const amount = finite(held['a']);
  if (round.length < 1 || side === null || amount === null || amount < 1) return null;
  const character = typeof held['c'] === 'string' ? held['c'] : '';
  const item = typeof held['e'] === 'string' ? held['e'] : '';
  const stake: ChohanStake = character && item ? { kind: 'item', character, item } : POINTS;
  const from = finite(held['f']);
  const to = finite(held['t']);
  const settled = from !== null && to !== null ? { from, to } : undefined;
  return {
    round,
    side,
    amount: Math.floor(amount),
    stake,
    ...(settled ? { settled } : {}),
    ...(held['v'] === 1 ? { voided: true as const } : {}),
  };
}

/** Writes a bet the way {@link readBet} reads it. */
export function writeBet(bet: ChohanBet): string {
  return JSON.stringify({
    r: bet.round,
    s: bet.side,
    a: bet.amount,
    ...(bet.stake.kind === 'item' ? { c: bet.stake.character, e: bet.stake.item } : {}),
    ...(bet.settled ? { f: bet.settled.from, t: bet.settled.to } : {}),
    ...(bet.voided ? { v: 1 } : {}),
  });
}

/** Whether a bet has been settled or came to nothing, so that nothing is left to do with it. */
export function isBetClosed(bet: ChohanBet): boolean {
  return bet.settled !== undefined || bet.voided === true;
}

/** Whether a bet is on the given throw. */
export function isBetOn(bet: ChohanBet | null, round: string): bet is ChohanBet {
  return bet !== null && round.length > 0 && bet.round === round;
}
