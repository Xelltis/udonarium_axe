/**
 * How high a piece carried off by force is set down: a trap that throws it to another cell, or a switch
 * that carries whoever pressed it.
 *
 * Left to itself, a carry stands the piece on top of whatever is there, as walking onto it would, so a
 * piece thrown onto a ledge is not left inside the ledge. A carry may also name a height, in cells, for
 * a piece meant to hang in the air or to sink below the floor.
 */

/** As far up or down as a carry may set a piece down, in cells. */
export const MAX_CARRY_HEIGHT = 99;

/** A height in cells, or null for on top of whatever stands there. */
export type CarryHeight = number | null;

/**
 * Reads a stored height: nothing, or anything but a number, is on top of whatever stands there, which
 * is also how ground and switches made before a height could be named are read. A number is kept to a
 * hundredth of a cell and within the most either way.
 */
export function readCarryHeight(value: unknown): CarryHeight {
  if (value === null || value === undefined) return null;
  const held = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim() || NaN) : NaN;
  if (!Number.isFinite(held)) return null;
  return Math.max(-MAX_CARRY_HEIGHT, Math.min(MAX_CARRY_HEIGHT, Math.round(held * 100) / 100));
}

/** A height as it is stored as text: empty for on top of whatever stands there. */
export function writeCarryHeight(height: CarryHeight): string {
  return height === null ? '' : String(height);
}
