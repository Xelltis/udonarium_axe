/**
 * The two ways to call a throw of two dice: even (丁) or odd (半).
 */
export type ChohanSide = 'cho' | 'han';

/** The two dice of one throw, each from 1 to 6. */
export type ChohanDice = readonly [number, number];

/** How many throws the room remembers, newest first. */
export const CHOHAN_HISTORY_LIMIT = 10;

/** The points a browser starts with, and comes back to once it has nothing left. */
export const CHOHAN_STARTING_POINTS = 1000;

/** The side a throw falls on: even when the two dice add up to an even number, odd otherwise. */
export function sideOfDice(dice: ChohanDice): ChohanSide {
  return (dice[0] + dice[1]) % 2 === 0 ? 'cho' : 'han';
}

/** Whether a number is one face of a die. */
function isFace(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 6;
}

/** Reads a throw written as `a,b`, or null for anything that is not two faces. */
export function readDice(text: unknown): ChohanDice | null {
  const parts = `${text ?? ''}`.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 2 || !parts.every(isFace)) return null;
  return [parts[0], parts[1]];
}

/** Writes a throw the way {@link readDice} reads it. */
export function writeDice(dice: ChohanDice): string {
  return `${dice[0]},${dice[1]}`;
}

/** The throws a room remembers, newest first, read from `a,b;a,b;…`; anything unreadable is left out. */
export function readHistory(text: unknown): ChohanDice[] {
  return `${text ?? ''}`
    .split(';')
    .map((part) => readDice(part))
    .filter((dice): dice is ChohanDice => dice !== null)
    .slice(0, CHOHAN_HISTORY_LIMIT);
}

/** The history with a new throw put first, the oldest dropped past {@link CHOHAN_HISTORY_LIMIT}. */
export function pushHistory(text: unknown, dice: ChohanDice): string {
  return [dice, ...readHistory(text)].slice(0, CHOHAN_HISTORY_LIMIT).map(writeDice).join(';');
}

/**
 * Two faces from random bytes, read without leaning toward any face: a byte past the last whole
 * multiple of six is passed over. Null when the bytes run out first, which is for the caller to
 * answer with more bytes.
 */
export function diceFromBytes(bytes: ArrayLike<number>): ChohanDice | null {
  const faces: number[] = [];
  for (let i = 0; i < bytes.length && faces.length < 2; i++) {
    const byte = bytes[i];
    if (byte < 252) faces.push((byte % 6) + 1);
  }
  return faces.length === 2 ? [faces[0], faces[1]] : null;
}

/**
 * The amount a bet is worth once the throw is known: what was staked, gained on the right side and
 * lost on the wrong one. The house takes nothing.
 */
export function payoutOf(side: ChohanSide, amount: number, dice: ChohanDice): number {
  return sideOfDice(dice) === side ? amount : -amount;
}

/**
 * The value a character's item comes to once a bet on it is settled: raised by the payout, never
 * below nothing and never past the item's upper bound where it has one.
 */
export function stakeAfter(value: number, payout: number, upperBound: number | null = null): number {
  const raised = Math.max(0, value + payout);
  return upperBound === null ? raised : Math.min(raised, Math.max(upperBound, value));
}

/**
 * How much may be staked out of what is held: a whole number from 1 up to all of it, or nothing where
 * nothing is held or the amount is no amount.
 */
export function clampStake(amount: number, held: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(held) || held < 1) return 0;
  return Math.max(0, Math.min(Math.floor(amount), Math.floor(held)));
}
