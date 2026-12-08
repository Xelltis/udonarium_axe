import type { Card } from '@axe/domain/card/card';

/** The attribute a hand's part of the list of everyone's hands names its holder by. */
export const HAND_HOLDER_ATTRIBUTE = 'data-hand-holder';

/** The attribute the list of everyone's hands is told by, which its hands lie inside. */
export const HAND_OVERVIEW_ATTRIBUTE = 'data-hand-overview';

/** The class of this seat's hand rail. */
export const HAND_RAIL_CLASS = 'hand-rail';

/** Where a card carried about the screen is let go of, as far as the hands are concerned. */
export type HandDropTarget =
  /** This seat's hand rail, which holds the hand it works. */
  | { readonly kind: 'rail' }
  /** One hand of the list of everyone's hands. */
  | { readonly kind: 'hand'; readonly holder: string }
  /** The list of everyone's hands, outside all of its hands. */
  | { readonly kind: 'list' }
  /** Anywhere else. */
  | { readonly kind: 'none' };

/** Where a carried card was taken up from. */
export type HandDragSource =
  /** A hand: this seat's rail for its own, or a hand of the list. */
  | { readonly kind: 'hand'; readonly holder: string }
  /** The table, where it lay loose. */
  | { readonly kind: 'table' };

/** What letting a card go of over a hand does. */
export type HandDropMove =
  | { readonly kind: 'give'; readonly to: string }
  | { readonly kind: 'draw'; readonly from: string; readonly into: string }
  | { readonly kind: 'move'; readonly from: string; readonly to: string }
  | { readonly kind: 'take'; readonly to: string }
  | { readonly kind: 'none' };

/** Who carries a card, as far as where it may be let go of turns on it. */
export interface HandDropSeat {
  /** The hand this seat's rail works, its own or another it may work. */
  readonly mine: string;
  /** Every hand this seat may work as the one holding it: its own, and the characters' it may. */
  readonly worked: readonly string[];
  /** Whether this seat may hold and carry cards at all, which a guest may not. */
  readonly holdsCards: boolean;
  /** Whether this seat may move a card from any hand to any other, as the game master may. */
  readonly movesBetweenHands: boolean;
  /**
   * Every hand that may be named to this seat as one for a card to go to (`HandHolder.offered`): every
   * seat's, and a character's the room takes cards into and whose name is not kept from this seat.
   */
  readonly offered: readonly string[];
}

/**
 * Where a card is let go of, read from the elements under the pointer, topmost first: the first that
 * lies in this seat's hand rail, in a hand of the list of everyone's hands, or in that list outside
 * its hands. Elements of anything else lying over them, as the card carried itself, are passed over.
 */
export function handDropTargetOf(elements: readonly Element[]): HandDropTarget {
  for (const element of elements) {
    const found = element.closest(`.${HAND_RAIL_CLASS}, [${HAND_HOLDER_ATTRIBUTE}], [${HAND_OVERVIEW_ATTRIBUTE}]`);
    if (!found) continue;
    if (found.classList.contains(HAND_RAIL_CLASS)) return { kind: 'rail' };
    const holder = found.getAttribute(HAND_HOLDER_ATTRIBUTE);
    if (holder !== null && holder.length > 0) return { kind: 'hand', holder };
    return { kind: 'list' };
  }
  return { kind: 'none' };
}

/**
 * What letting a card go of over a hand does: one taken from a hand this seat works is given to
 * another, one taken from another hand is drawn into the hand this seat works that it is let go of
 * over, one off the table goes into the hand it is let go of over, and one moved between two hands
 * this seat does not work goes only where the seat may move a card between any hands, as the game
 * master may. A card goes into a hand this seat does not work only where that hand is offered to it
 * (`HandDropSeat.offered`), as the hands' service gives, moves and puts one in, so a hand lit as a
 * place to let a card go takes it. Nothing happens for a seat that may not hold cards, for a card let
 * go of over the hand it came from, over the list outside its hands or away from the hands. The rail
 * stands for the hand it works. Whether the hands and the card are still there is for whoever carries
 * the move out to ask again.
 */
export function handDropMove(source: HandDragSource, target: HandDropTarget, seat: HandDropSeat): HandDropMove {
  if (!seat.holdsCards || seat.mine.length < 1) return { kind: 'none' };
  if (target.kind === 'none' || target.kind === 'list') return { kind: 'none' };
  const to = target.kind === 'rail' ? seat.mine : target.holder;
  const takes = seat.offered.includes(to);
  if (source.kind === 'table') return takes || seat.worked.includes(to) ? { kind: 'take', to } : { kind: 'none' };
  const from = source.holder;
  if (from === to) return { kind: 'none' };
  if (seat.worked.includes(from)) return takes ? { kind: 'give', to } : { kind: 'none' };
  if (seat.worked.includes(to)) return { kind: 'draw', from, into: to };
  return seat.movesBetweenHands && takes ? { kind: 'move', from, to } : { kind: 'none' };
}

/** The moves of a card between hands, as the service of the room's hands makes them. */
export interface HandMoves {
  give(card: Card, to: string): boolean;
  draw(card: Card, from: string, into: string): boolean;
  move(card: Card, from: string, to: string): boolean;
  takeFromTable(card: Card, to: string): boolean;
}

/** Makes a move of a card, which is checked again as it is made. Whether the card moved. */
export function carryOutHandDrop(move: HandDropMove, card: Card, hands: HandMoves): boolean {
  switch (move.kind) {
    case 'give':
      return hands.give(card, move.to);
    case 'draw':
      return hands.draw(card, move.from, move.into);
    case 'move':
      return hands.move(card, move.from, move.to);
    case 'take':
      return hands.takeFromTable(card, move.to);
    case 'none':
      return false;
  }
}
