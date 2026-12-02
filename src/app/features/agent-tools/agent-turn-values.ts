/**
 * What a piece holds under the sheet item the turn order is sorted by, as the order reads it: a number,
 * text, or null for a piece that holds no such item.
 */
export type TurnSortValue = number | string | null;

function isNumber(value: TurnSortValue): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * The values to write on pieces, given in the order they are to act in, for the turn order to take
 * them in that order ahead of every piece left out, which keeps its value.
 *
 * Where the values the pieces hold now are numbers, no two the same, and each beyond every number a
 * piece left out holds, they are handed round again in the order wanted, so the values the room uses
 * stay as they were. Otherwise each piece gets a new whole number, one apart, counting on past the
 * pieces left out: from the count of pieces down to 1 where the larger acts first, from 1 up where
 * the smaller does, where every piece is given. A piece left out that holds text or no such item is
 * not counted, as no number goes before or after it.
 *
 * @param given what the pieces hold now, in the order they are to act in
 * @param leftOut what the pieces of the turn order left out hold now
 * @param descending whether the larger value acts first
 */
export function turnSortValuesFor(
  given: readonly TurnSortValue[],
  leftOut: readonly TurnSortValue[],
  descending: boolean
): number[] {
  const others = leftOut.filter(isNumber);
  const bound = others.length < 1 ? null : descending ? Math.max(...others) : Math.min(...others);
  const beyond = (value: number) => bound === null || (descending ? value > bound : value < bound);
  const held = given.filter(isNumber);
  if (held.length === given.length && new Set(held).size === held.length && held.every(beyond)) {
    return [...held].sort((a, b) => (descending ? b - a : a - b));
  }
  const count = given.length;
  if (descending) {
    const base = bound === null ? 0 : Math.floor(bound);
    return given.map((_, place) => base + count - place);
  }
  const base = bound === null ? count + 1 : Math.ceil(bound);
  return given.map((_, place) => base - count + place);
}
