import type { ChohanBet } from '@axe/domain/chohan/chohan-bet';
import { type ChohanDice, type ChohanSide, payoutOf, sideOfDice } from '@axe/domain/chohan/chohan-rules';

/**
 * What a bet came to once the throw is shown: won or lost by how much, with what the stake went from
 * and to where the seat has settled it, or nothing, its stake gone.
 */
export type ChohanOutcome =
  | {
      readonly kind: 'won' | 'lost';
      readonly payout: number;
      readonly settled: { readonly from: number; readonly to: number } | null;
    }
  | { readonly kind: 'void' };

/** What a bet came to on a throw, or null before the throw is shown. */
export function outcomeOf(bet: ChohanBet, dice: ChohanDice | null): ChohanOutcome | null {
  if (!dice) return null;
  if (bet.voided) return { kind: 'void' };
  const payout = payoutOf(bet.side, bet.amount, dice);
  return { kind: payout > 0 ? 'won' : 'lost', payout, settled: bet.settled ?? null };
}

/** How much is on each side, and by how many seats. */
export interface ChohanSideTotals {
  readonly cho: { readonly amount: number; readonly seats: number };
  readonly han: { readonly amount: number; readonly seats: number };
}

/** Adds up the bets on each side. */
export function sideTotalsOf(bets: readonly { readonly bet: ChohanBet }[]): ChohanSideTotals {
  const totals = { cho: { amount: 0, seats: 0 }, han: { amount: 0, seats: 0 } };
  for (const { bet } of bets) {
    totals[bet.side].amount += bet.amount;
    totals[bet.side].seats += 1;
  }
  return totals;
}

/** How many seats bet on the side a throw fell on, those whose stake came to nothing left out. */
export function winnersOf(bets: readonly { readonly bet: ChohanBet }[], dice: ChohanDice): number {
  const side: ChohanSide = sideOfDice(dice);
  return bets.filter(({ bet }) => bet.side === side && !bet.voided).length;
}
