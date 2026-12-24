import { Attributes } from '@axe/core/sync/attributes';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectSerializer, SavedAttributes } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';

const IDENTIFIER_ATTRIBUTE = 'identifier';

let readingRoom = false;

/**
 * Reads a whole room back, in place of the one taken away just before and with every identifier in it
 * already said to be coming back. While it is read, what is kept under its identifier only as a part of a
 * room takes it up (see {@link isReadingRoom}), and none of it is said to be coming back again.
 */
export function readRoom(read: () => void): void {
  const outer = readingRoom;
  readingRoom = true;
  try {
    read();
  } finally {
    readingRoom = outer;
  }
}

/** Whether a whole room is being read back, as opposed to one thing of it brought into a room in play. */
export function isReadingRoom(): boolean {
  return readingRoom;
}

/**
 * The object's fields as XML attributes, with its identifier written alongside them.
 *
 * The serializer leaves identifiers out, so whatever is read back is a new object under a new
 * name. That is wrong for an object others point at by its identifier, which has to come back
 * as itself for those pointers to find it.
 */
export function toAttributesKeepingIdentifier(gameObject: GameObject): Attributes {
  return {
    ...ObjectSerializer.toAttributes(gameObject.toContext().syncData),
    [IDENTIFIER_ATTRIBUTE]: gameObject.identifier,
  };
}

/** How an object read back from a file takes up the identifier written with it. */
export interface KeepIdentifierOptions {
  /**
   * What happens when something here already goes by the identifier: the object read back takes
   * its place, as a preset brought in again does, or stands beside it as a copy under a fresh
   * identifier, for an object whose parts are tied to it by its identifier. Taking its place is
   * the default.
   */
  whenTaken?: 'replace' | 'copy';
}

/**
 * Reads the fields back from a file into the object, taking up the identifier written with them.
 *
 * The written identifier is kept only when it has not been deleted in this room, nor, when asked
 * to copy, is gone by here already; otherwise the object stays under the fresh identifier it was
 * made with. Everyone else at the table has a deleted one down as gone and would answer its
 * return with the deletion again, taking it from the one who brought it back. A room server keeps
 * what was deleted for longer than this browser does, as across a reload, so an identifier kept
 * that nothing here goes by is said to be coming back first.
 */
export function parseAttributesKeepingIdentifier(
  gameObject: GameObject,
  attributes: SavedAttributes,
  options: KeepIdentifierOptions = {}
): void {
  const context = gameObject.toContext();
  const syncData = context.syncData as Record<string, unknown>;
  ObjectSerializer.parseAttributes(syncData, attributes);
  const persisted = takePersistedIdentifierOut(syncData);
  gameObject.apply(context);
  takeUpPersistedIdentifier(gameObject, persisted, options);
}

/**
 * Takes the identifier written with an object's fields out of the fields read back, where it was
 * read in among them, and gives it back. The object's context is the one place an identifier
 * belongs; it is no part of what is synchronised.
 */
export function takePersistedIdentifierOut(fields: Record<string, unknown>): unknown {
  const persisted = fields[IDENTIFIER_ATTRIBUTE];
  delete fields[IDENTIFIER_ATTRIBUTE];
  return persisted;
}

/**
 * Has an object read back from a file, not yet in the store, take up the identifier written with it,
 * by the rules {@link parseAttributesKeepingIdentifier} reads by, and says whether it did. An object
 * whose fields are kept some other way than in its sync data, as a node keeps them in its attributes,
 * reads them itself and asks here.
 */
export function takeUpPersistedIdentifier(
  gameObject: GameObject,
  persisted: unknown,
  options: KeepIdentifierOptions = {}
): boolean {
  if (
    typeof persisted !== 'string' ||
    persisted.length < 1 ||
    ObjectStore.instance.isDeleted(persisted) ||
    (options.whenTaken === 'copy' && ObjectStore.instance.get(persisted))
  ) {
    return false;
  }
  gameObject.takeIdentifier(persisted);
  if (!readingRoom && !ObjectStore.instance.get(persisted)) ObjectStore.instance.announceComingBack([persisted]);
  return true;
}
