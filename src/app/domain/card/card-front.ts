/** The state of a card lying face down (`CardState.BACK`), as it is synced. */
const FACE_DOWN_STATE = 1;

/** Whether a card's synced state, as written, has it lying face down; one that says nothing lies face up. */
export function isFaceDownState(state: unknown): boolean {
  return Number(state) === FACE_DOWN_STATE;
}

/** How a card lies, as far as who is shown its front turns on it. */
export interface CardLie {
  /** Whether it lies on its own rather than inside a pile, whose fronts only the game master looks through. */
  readonly loose: boolean;
  /** Whether it lies face up. */
  readonly faceUp: boolean;
  /** The one peeking at it, empty for nobody. */
  readonly owner: string;
  /** Who keeps the hand it is in (`keeperOfHolder`), empty where it is in none or nobody keeps it. */
  readonly keeper: string;
}

/**
 * Who is shown a card's front, its picture, its name and its words, besides whoever sees what is kept
 * back: nobody else for one inside a pile; the one peeking at it alone, whichever way it lies; everyone
 * for one lying face up; and for one lying face down, whoever keeps the hand it is in. The table shows a
 * card by this rule (`Card.isFrontOpenTo`), and a recording tells of a card by it.
 */
export function cardFrontShownTo(card: CardLie): 'everyone' | readonly string[] {
  if (!card.loose) return [];
  if (card.owner.length > 0) return [card.owner];
  if (card.faceUp) return 'everyone';
  return card.keeper.length > 0 ? [card.keeper] : [];
}
