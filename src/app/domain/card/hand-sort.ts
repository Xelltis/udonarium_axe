import { Card } from '@axe/domain/card/card';
import { JOKER_RANK, trumpCodeOf, trumpRankOf } from '@axe/domain/card/trump-card';

/**
 * The ways the hand rail lays out a hand: as arranged by hand, by suit, by rank, or by name.
 *
 * Only the arrangement by hand is kept with the cards and shared; the others are how one browser
 * shows the hand, and leave that order alone.
 */
export const HAND_SORTS = ['manual', 'suit', 'rank', 'name'] as const;

export type HandSort = (typeof HAND_SORTS)[number];

/** The suits in the order the trump deck is made in, clubs first; the jokers come after them all. */
const SUIT_ORDER = ['c', 'd', 'h', 's'] as const;

/** Where the jokers stand among the ranks: after the kings. */
const JOKER_PLACE = 14;

const NAME_ORDER = new Intl.Collator('ja', { numeric: true });

interface TrumpPlace {
  /** The suit's place, the jokers after the four suits. */
  readonly suit: number;
  /** The rank from 1 to 13, the jokers after the kings. */
  readonly rank: number;
  /** The number a joker is printed with, which puts the jokers in order among themselves; 0 for the rest. */
  readonly joker: number;
}

/** The way a stored value names, or the arrangement by hand for anything it does not name. */
export function readHandSort(stored: string | null): HandSort {
  return HAND_SORTS.find((sort) => sort === stored) ?? 'manual';
}

/**
 * The hand laid out the given way, as a new list; the cards keep the order they came in where the
 * way is the arrangement by hand, and wherever two of them stand level, as two cards of one kind do.
 *
 * By suit, the trump cards go in clubs, diamonds, hearts and spades, each suit from the ace to the
 * king, with the jokers after the spades. By rank, they go from the aces to the kings, each rank in
 * that order of suits, with the jokers after the kings. Either way, the cards that are no trump
 * card follow them all, by name. By name, every card goes by its name alone, numbers in a name
 * counted as numbers.
 */
export function sortHandCards(cards: readonly Card[], sort: HandSort): Card[] {
  if (sort === 'manual') return [...cards];
  if (sort === 'name') return [...cards].sort(byName);
  const places = new Map(cards.map((card) => [card, trumpPlaceOf(card)]));
  return [...cards].sort((a, b) => {
    const placeA = places.get(a) ?? null;
    const placeB = places.get(b) ?? null;
    if (placeA && placeB) return sort === 'suit' ? bySuit(placeA, placeB) : byRank(placeA, placeB);
    if (placeA) return -1;
    if (placeB) return 1;
    return byName(a, b);
  });
}

function trumpPlaceOf(card: Card): TrumpPlace | null {
  const rank = trumpRankOf(card);
  const code = trumpCodeOf(card);
  if (rank === null || code === null) return null;
  if (rank === JOKER_RANK) return { suit: SUIT_ORDER.length, rank: JOKER_PLACE, joker: Number(code.slice(1)) };
  return { suit: SUIT_ORDER.findIndex((suit) => suit === code[0]), rank, joker: 0 };
}

function bySuit(a: TrumpPlace, b: TrumpPlace): number {
  return a.suit - b.suit || a.rank - b.rank || a.joker - b.joker;
}

function byRank(a: TrumpPlace, b: TrumpPlace): number {
  return a.rank - b.rank || a.suit - b.suit || a.joker - b.joker;
}

function byName(a: Card, b: Card): number {
  return NAME_ORDER.compare(a.name, b.name);
}
