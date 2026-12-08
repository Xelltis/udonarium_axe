import { Card } from '@axe/domain/card/card';
import { isHeldBy } from '@axe/domain/card/hand-location';

/** Whether the card sits in the given hand, a seat's or a character's, rather than on the table or in another. */
export function isHandCardOf(card: Card, holder: string): boolean {
  return isHeldBy(card.location.name, holder);
}

/** The cards in the given hand, a seat's or a character's, in the order they were taken into it. */
export function selectHandCardsOf(cards: readonly Card[], holder: string): Card[] {
  return cards.filter((card) => isHandCardOf(card, holder)).sort((a, b) => a.handOrder - b.handOrder);
}
