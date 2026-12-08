import { clamp } from '@axe/core/util/clamp';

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

/**
 * The element a card's words are kept in on the side it lies on, whoever looks: the face text while
 * it lies face up, and the back text, which is no secret, while it lies face down. The table writes
 * them over the side it lays (`Card.wordsShownOn`), and a recording's board over the side it shows.
 */
export function laidWordsElementOf(faceUp: boolean): 'text' | 'backtext' {
  return faceUp ? 'text' : 'backtext';
}

/** The size a card keeps for the words over it where it keeps none. */
export const CARD_FONT_SIZE = 18;
/** The colour of the words over a card where it keeps none, or keeps one that is no `#rrggbb`. */
export const CARD_FONT_COLOR = '#16171c';
const FONT_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * The size a card keeps for the words over it, from what it holds: a whole number from 1 to 120, and
 * the default where it holds nothing, an empty value or something that is no number.
 */
export function cardFontSizeOf(held: unknown): number {
  if (held == null || held === '') return CARD_FONT_SIZE;
  const value = Number(held);
  return Number.isFinite(value) ? clamp(Math.round(value), 1, 120) : CARD_FONT_SIZE;
}

/** The colour a card keeps for the words over it, from what it holds: a `#rrggbb`, or the default. */
export function cardFontColorOf(held: unknown): string {
  const value = held == null ? '' : `${held}`;
  return FONT_COLOR.test(value) ? value : CARD_FONT_COLOR;
}

/**
 * How tall, in px on a table of the card's own size, the words over a card are written: the size it
 * keeps and a little more, as a shared note's size is read.
 */
export function cardWordsPx(fontSize: number): number {
  return fontSize + 9;
}
