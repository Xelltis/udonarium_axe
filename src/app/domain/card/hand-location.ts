export const HAND_LOCATION_PREFIX = 'hand:';

/**
 * The mark that opens whose a hand is where a character holds it rather than a seat: what follows it
 * is the character's identifier, so `hand:@<identifier>` is that character's hand. No seat goes by a
 * user id that opens with it.
 */
export const CHARACTER_HAND_MARK = '@';

/** The location name a card takes while it is held in a hand: a seat's, by its user id, or a character's. */
export function handLocationOf(holder: string): string {
  return HAND_LOCATION_PREFIX + holder;
}

/** Whether a location name puts the object in some hand; a bare prefix with no holder does not count. */
export function isHandLocation(locationName: string): boolean {
  return locationName.startsWith(HAND_LOCATION_PREFIX) && locationName.length > HAND_LOCATION_PREFIX.length;
}

/** Whose a hand location is, as it names it after `hand:`, or null when the location is not a hand. */
export function handHolderOf(locationName: string): string | null {
  return isHandLocation(locationName) ? locationName.slice(HAND_LOCATION_PREFIX.length) : null;
}

/** Whose hand a character holds, as a card's place in it names it after `hand:`. */
export function characterHolderOf(identifier: string): string {
  return CHARACTER_HAND_MARK + identifier;
}

/** Whether a holder is a character, `@` and its identifier, rather than a seat. */
export function isCharacterHolder(holder: string | null | undefined): boolean {
  return (holder ?? '').startsWith(CHARACTER_HAND_MARK) && (holder ?? '').length > CHARACTER_HAND_MARK.length;
}

/** The identifier of the character a holder names, or null for a seat's hand. */
export function characterOfHolder(holder: string): string | null {
  return isCharacterHolder(holder) ? holder.slice(CHARACTER_HAND_MARK.length) : null;
}

/**
 * Who keeps a hand, read with who owns each character: a seat keeps its own, and a character's hand
 * is kept by whoever owns the character, nobody while nobody owns it or it is not there. The room
 * answers by it (`keeperOfHolder`), and so does a recording, which holds copies of the characters.
 */
export function keeperOfHolderOwnedBy(holder: string, ownerOfCharacter: (identifier: string) => string): string {
  const character = characterOfHolder(holder);
  return character === null ? holder : ownerOfCharacter(character);
}

/** Whether a location name is the hand of the given holder, a seat or a character; always false for an empty one. */
export function isHeldBy(locationName: string, holder: string): boolean {
  if (!holder) return false;
  return handHolderOf(locationName) === holder;
}

/**
 * Whether a location name is the given seat's own hand; always false for an empty user id, and for
 * one opening with the mark of a character's hand, whose hand is the character's and no seat's.
 */
export function isHandOf(locationName: string, userId: string): boolean {
  // Asked before a room has been joined, nobody holds anything.
  if (!userId || isCharacterHolder(userId)) return false;
  return handHolderOf(locationName) === userId;
}
