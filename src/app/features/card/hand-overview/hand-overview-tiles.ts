import type { Card } from '@axe/domain/card/card';
import { type HandSort, sortHandCards } from '@axe/domain/card/hand-sort';

/** One card of a hand as the list of everyone's hands draws it for this seat. */
export interface HandTile {
  readonly card: Card;
  /** The side of the card this seat is shown, as `CardGameService.shownFaceOf` answers. */
  readonly side: 'front' | 'back';
  /** The picture of that side, empty where there is none. */
  readonly imageUrl: string;
  /** Whether the card lies face up in the hand, shown to everyone. */
  readonly revealed: boolean;
  /**
   * Whether this seat is shown the front of a card kept from the rest of the table, as the game master
   * is shown the cards lying face down in another's hand.
   */
  readonly kept: boolean;
  /** The card's name where its front is shown, empty where it is not, which says nothing of it. */
  readonly name: string;
}

/** Whether two tiles draw the same. */
export function sameHandTile(a: HandTile, b: HandTile): boolean {
  return (
    a.card === b.card &&
    a.side === b.side &&
    a.imageUrl === b.imageUrl &&
    a.revealed === b.revealed &&
    a.kept === b.kept &&
    a.name === b.name
  );
}

/**
 * How a tile marks a card whose side shown is `side`: face up to everyone, or its front shown to the
 * reader while it lies face down in a hand the reader does not keep (`keptByReader`), which only one
 * who sees what is kept back is shown.
 */
export function handTileMarks(
  card: Pick<Card, 'isFront'>,
  side: 'front' | 'back',
  keptByReader: boolean
): { revealed: boolean; kept: boolean } {
  return { revealed: card.isFront, kept: side === 'front' && !card.isFront && !keptByReader };
}

/**
 * The order the list lays a hand out in: a hand this seat works the way this seat lays its hand out,
 * and any other in the order its holder arranged it by hand, so that how this seat sorts never lays
 * out by suit or rank what another keeps face down.
 */
export function handOrderShown(cards: readonly Card[], worked: boolean, sort: HandSort): Card[] {
  return worked ? sortHandCards(cards, sort) : [...cards];
}
