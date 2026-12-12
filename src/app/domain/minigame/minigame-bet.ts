import type { MinigameStake } from '@axe/domain/minigame/minigame-stake';

/**
 * What every game's bet holds, as a seat writes it on its own cursor: which throw, and what it is
 * staked out of. Once the throw is known and the seat has settled it, what the stake went from and to,
 * for the others to read, or that it came to nothing, its piece or item gone or no longer the seat's
 * to stake. What is called and how much is each game's own.
 */
export interface MinigameBet {
  readonly round: string;
  readonly stake: MinigameStake;
  readonly settled?: { readonly from: number; readonly to: number };
  readonly voided?: true;
}

/**
 * The round a bet written on a cursor is on, read without the rest of it, or null where nothing there
 * names one: whether a seat has bet on a round, whatever the game.
 */
export function betRoundOf(text: unknown): string | null {
  if (typeof text !== 'string' || text.length < 1) return null;
  try {
    const held: unknown = JSON.parse(text);
    const round = typeof held === 'object' && held !== null ? (held as Record<string, unknown>)['r'] : null;
    return typeof round === 'string' && round.length > 0 ? round : null;
  } catch {
    return null;
  }
}

/** Whether a bet has been settled or came to nothing, so that nothing is left to do with it. */
export function isBetClosed(bet: MinigameBet): boolean {
  return bet.settled !== undefined || bet.voided === true;
}

/** Whether a bet is on the given throw. */
export function isBetOn<Bet extends MinigameBet>(bet: Bet | null, round: string): bet is Bet {
  return bet !== null && round.length > 0 && bet.round === round;
}

/** What a settled bet's record carries of how it was settled. */
export function settledFields(bet: MinigameBet): { readonly f?: number; readonly t?: number; readonly v?: 1 } {
  return {
    ...(bet.settled ? { f: bet.settled.from, t: bet.settled.to } : {}),
    ...(bet.voided ? { v: 1 as const } : {}),
  };
}

/** Reads how a bet was settled from the record it was written in, as {@link settledFields} writes it. */
export function readSettledFields(held: Readonly<Record<string, unknown>>): Pick<MinigameBet, 'settled' | 'voided'> {
  const from = typeof held['f'] === 'number' && Number.isFinite(held['f']) ? held['f'] : null;
  const to = typeof held['t'] === 'number' && Number.isFinite(held['t']) ? held['t'] : null;
  return {
    ...(from !== null && to !== null ? { settled: { from, to } } : {}),
    ...(held['v'] === 1 ? { voided: true as const } : {}),
  };
}
