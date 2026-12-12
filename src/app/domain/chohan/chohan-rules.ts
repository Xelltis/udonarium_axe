/**
 * The two ways to call a throw of two dice: even (丁) or odd (半).
 */
export type ChohanSide = 'cho' | 'han';

/** The two dice of one throw, each from 1 to 6. */
export type ChohanDice = readonly [number, number];

/** How many dice a throw of chō-han is. */
export const CHOHAN_DIE_COUNT = 2;

/** The side a throw falls on: even when the two dice add up to an even number, odd otherwise. */
export function sideOfDice(dice: ChohanDice): ChohanSide {
  return (dice[0] + dice[1]) % 2 === 0 ? 'cho' : 'han';
}

/**
 * The amount a bet is worth once the throw is known: what was staked, gained on the right side and
 * lost on the wrong one. The house takes nothing.
 */
export function payoutOf(side: ChohanSide, amount: number, dice: ChohanDice): number {
  return sideOfDice(dice) === side ? amount : -amount;
}
