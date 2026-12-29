import { crowdKindOf } from '@axe/domain/chat/palette-crowd';

/** How many names are kept in order, those last in it let go of first. */
export const PALETTE_ORDER_MOST = 300;

/**
 * Things in the order their names were left in, those of names never put in order after the rest, as they came.
 * One more of a kind that was, as a goblin D come to stand beside A to C, has the place of its kind.
 */
export function inKeptOrder<Thing>(
  things: readonly Thing[],
  nameOf: (thing: Thing) => string,
  order: readonly string[]
): Thing[] {
  const places = new Map(order.map((name, at) => [name, at]));
  const kinds = new Map<string, number>();
  for (const [at, name] of order.entries()) {
    const kind = crowdKindOf(name);
    if (!kinds.has(kind)) kinds.set(kind, at);
  }
  const placeOf = (name: string) => places.get(name) ?? kinds.get(crowdKindOf(name)) ?? order.length;
  // Sorting leaves things of one place as they came.
  return [...things].sort((a, b) => placeOf(nameOf(a)) - placeOf(nameOf(b)));
}

/**
 * The order kept once some names were put in one of their own: they take the places they had among them anew, so
 * that names not among them stay where they were, and names new to it come last.
 */
export function keptOrderAfter(order: readonly string[], arranged: readonly string[]): string[] {
  const moved = [...new Set(arranged)];
  const known = new Set(order);
  const after = [...order, ...moved.filter((name) => !known.has(name))];
  const among = new Set(moved);
  let next = 0;
  return after.map((name) => (among.has(name) ? moved[next++] : name)).slice(0, PALETTE_ORDER_MOST);
}

/** The order as it was written down; none for anything unreadable. */
export function parsePaletteOrder(raw: string | null): string[] {
  try {
    const kept: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(kept)) return [];
    return [...new Set(kept.filter((name): name is string => typeof name === 'string' && name !== ''))].slice(
      0,
      PALETTE_ORDER_MOST
    );
  } catch {
    return [];
  }
}
