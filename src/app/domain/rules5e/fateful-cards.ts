import { partOf } from '@axe/domain/rules5e/item-stores';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/** The decks whose cards have something befall whoever draws them, one for each edition. */
export const DECK_OF: Readonly<Record<RulesEdition, string>> = {
  '5.1': 'deck-of-many-things',
  '5.2.1': 'mysterious-deck',
};

/** Which cards a deck has, by the die thrown for that as it is found, and which of those that go once drawn are gone. */
export const kindOf = (deck: string): string => partOf(deck, 'cards');
export const goneFrom = (deck: string, card: string): string => partOf(deck, card);

/** The cards that are out of the deck for good once they have been drawn. */
export const LEAVING = ['fool', 'jester'] as const;

export type FateCard =
  | 'balance'
  | 'comet'
  | 'donjon'
  | 'euryale'
  | 'fates'
  | 'flames'
  | 'fool'
  | 'gem'
  | 'jester'
  | 'key'
  | 'knight'
  | 'moon'
  | 'puzzle'
  | 'rogue'
  | 'ruin'
  | 'sage'
  | 'skull'
  | 'star'
  | 'sun'
  | 'talons'
  | 'throne'
  | 'void';

/** The thirteen cards of the older deck, and the nine more of a whole one, each as likely as another. */
const FEWER: readonly FateCard[] = [
  'sun',
  'moon',
  'star',
  'throne',
  'key',
  'knight',
  'void',
  'flames',
  'skull',
  'ruin',
  'euryale',
  'rogue',
  'jester',
];
const MORE: readonly FateCard[] = ['sage', 'comet', 'fates', 'gem', 'talons', 'puzzle', 'donjon', 'balance', 'fool'];

type Faces = readonly (readonly [upTo: number, card: FateCard])[];

/** The cards of the newer deck by the faces of a d100, of the thirteen and of the twenty-two. */
const NEWER_FEWER: Faces = [
  [8, 'euryale'],
  [16, 'flames'],
  [24, 'jester'],
  [32, 'key'],
  [40, 'knight'],
  [48, 'moon'],
  [56, 'rogue'],
  [64, 'ruin'],
  [72, 'skull'],
  [80, 'star'],
  [88, 'sun'],
  [96, 'throne'],
  [100, 'void'],
];
const NEWER_WHOLE: Faces = [
  [5, 'balance'],
  [10, 'comet'],
  [14, 'donjon'],
  [18, 'euryale'],
  [23, 'fates'],
  [27, 'flames'],
  [31, 'fool'],
  [36, 'gem'],
  [41, 'jester'],
  [46, 'key'],
  [51, 'knight'],
  [56, 'moon'],
  [60, 'puzzle'],
  [64, 'rogue'],
  [68, 'ruin'],
  [73, 'sage'],
  [77, 'skull'],
  [82, 'star'],
  [87, 'sun'],
  [91, 'talons'],
  [96, 'throne'],
  [100, 'void'],
];

/** The die thrown for a card out of a deck, and the card for each face of it, those gone from it left out by drawing anew. */
export function facesOf(edition: RulesEdition, isWhole: boolean): { readonly sides: number; readonly faces: Faces } {
  if (edition === '5.2.1') return { sides: 100, faces: isWhole ? NEWER_WHOLE : NEWER_FEWER };
  const cards = isWhole ? [...FEWER, ...MORE] : FEWER;
  return { sides: cards.length, faces: cards.map((card, at) => [at + 1, card] as const) };
}
