import { ObjectStore } from '@axe/core/sync/object-store';
import {
  characterOfHolder,
  handHolderOf,
  isCharacterHolder,
  keeperOfHolderOwnedBy,
} from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * The character holding a hand, or null for a seat's hand, or one held by a character that is not
 * here: taken away, or not come yet.
 */
export function characterHolding(holder: string): GameCharacter | null {
  const identifier = characterOfHolder(holder);
  if (identifier === null) return null;
  const piece = ObjectStore.instance.get(identifier);
  return piece instanceof GameCharacter ? piece : null;
}

/**
 * Who keeps a hand: the one user shown the fronts of the cards lying face down in it. A seat keeps
 * its own; a character's hand is kept by whoever owns the character, and by nobody while nobody owns
 * it or the character is not here, which leaves its fronts to the game master. A user id that reads
 * the same as a character's holder keeps nothing of that character's hand.
 *
 * This is the one place that answers it: what a card shows this seat, which hands the lists say this
 * seat may read, and what the room server is asked to hand over all turn on it.
 */
export function keeperOfHolder(holder: string): string {
  return keeperOfHolderOwnedBy(holder, () => characterHolding(holder)?.owner ?? '');
}

/** Who keeps the hand a location name puts a card in, as {@link keeperOfHolder} answers; nobody off the hands. */
export function keeperOfLocation(locationName: string): string {
  const holder = handHolderOf(locationName);
  return holder === null ? '' : keeperOfHolder(holder);
}

/**
 * Whether the given user keeps the hand a location name puts a card in; never for an empty user id,
 * nor for one opening with the mark of a character's hand, which no seat goes by.
 */
export function isKeptBy(locationName: string, userId: string): boolean {
  if (!userId || isCharacterHolder(userId)) return false;
  return keeperOfLocation(locationName) === userId;
}
