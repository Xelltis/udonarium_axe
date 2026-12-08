/**
 * What a room does with the part of a cell a move counted in cells leaves over.
 *
 * A movement read off a sheet and divided by what one cell stands for, multiplied by a kind of
 * move or held to a cap in metres, need not come to a whole number of cells, and every game that
 * counts cells says what becomes of the part left over:
 *
 * - `down` — the part cell is lost: two and a half cells walk two
 * - `up` — the part cell counts as a whole one: two and a half walk three
 * - `nearest` — half a cell or more counts as a whole one and less is lost: two and a half walk
 *   three, two and a quarter two
 *
 * A move measured along a line keeps its fraction, so none of this reaches it.
 */
export const MOVE_ROUNDINGS = ['down', 'up', 'nearest'] as const;

export type MoveRounding = (typeof MOVE_ROUNDINGS)[number];

/** The part cell is lost, which is what a room does unless it says otherwise. */
export const DEFAULT_MOVE_ROUNDING: MoveRounding = 'down';

/** The value as a way of rounding, or null when it names none, so the caller can fall back to another answer. */
export function asMoveRounding(value: unknown): MoveRounding | null {
  return typeof value === 'string' && (MOVE_ROUNDINGS as readonly string[]).includes(value)
    ? (value as MoveRounding)
    : null;
}

/**
 * How far a count may stray from a whole or a half cell and still be read as that cell.
 *
 * A length a binary fraction cannot hold exactly, such as three tenths walked in cells of a tenth,
 * divides out a hair under or over the number it is. Rounding down, a hair under would lose a cell;
 * rounding up, a hair over would gain one; to the nearest, a hair under the half would lose one.
 */
const ROUNDING_ALLOWANCE = 1e-9;

/** A count of cells made whole as `rounding` says, never fewer than none. */
export function roundMoveCells(cells: number, rounding: MoveRounding): number {
  switch (rounding) {
    case 'up':
      return Math.max(0, Math.ceil(cells - ROUNDING_ALLOWANCE));
    case 'nearest':
      return Math.max(0, Math.floor(cells + 0.5 + ROUNDING_ALLOWANCE));
    default:
      return Math.max(0, Math.floor(cells + ROUNDING_ALLOWANCE));
  }
}
