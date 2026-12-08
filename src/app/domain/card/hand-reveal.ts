import type { Card } from '@axe/domain/card/card';

/**
 * How a room lets the cards held in hands be shown to the other seats: each holder chooses card by
 * card, every card is shown to everyone, or none is. A card is shown by lying face up in the hand.
 */
export type HandReveal = 'each' | 'all' | 'none';

/** The ways a room can show the cards held in hands, in the order the room settings offer them. */
export const HAND_REVEALS: readonly HandReveal[] = ['each', 'all', 'none'];

/** The way a room shows hands until it says otherwise: each holder chooses. */
export const DEFAULT_HAND_REVEAL: HandReveal = 'each';

/**
 * The way of showing hands a value names. Anything else, a room saved before there was a way among
 * it, reads as the default.
 */
export function asHandReveal(value: unknown): HandReveal {
  return HAND_REVEALS.includes(value as HandReveal) ? (value as HandReveal) : DEFAULT_HAND_REVEAL;
}

/**
 * Whether a card enters a hand face up. Only where every hand is shown, and even there face down
 * when it comes out of another seat's hand where that may not stay face up.
 */
export function entersHandFaceUp(
  reveal: HandReveal,
  outOfAnotherHand: boolean,
  keepsFaceUpOutOfAnotherHand: boolean
): boolean {
  if (reveal !== 'all') return false;
  return !outOfAnotherHand || keepsFaceUpOutOfAnotherHand;
}

/** Whether the one holding a card face down in their hand may show it to everyone, as the room's way allows. */
export function mayRevealHandCard(reveal: HandReveal, card: Pick<Card, 'isFront'>): boolean {
  return reveal !== 'none' && !card.isFront;
}

/** Whether the one holding a card shown in their hand may lay it face down again, as the room's way allows. */
export function mayHideHandCard(reveal: HandReveal, card: Pick<Card, 'isFront'>): boolean {
  return reveal === 'each' && card.isFront;
}

/**
 * Turns every card held in any hand to the side a way of showing hands asks for: face up where all
 * are shown and face down where none is, while where each holder chooses every card is left as it
 * lies. Cards outside hands are left alone. Gives back the cards it turned.
 */
export function alignHandCards(cards: readonly Card[], reveal: HandReveal): Card[] {
  if (reveal === 'each') return [];
  const faceUp = reveal === 'all';
  const turned = cards.filter((card) => card.isInAnyHand && card.isFront !== faceUp);
  for (const card of turned) {
    if (faceUp) card.faceUp();
    else card.faceDown();
  }
  return turned;
}
