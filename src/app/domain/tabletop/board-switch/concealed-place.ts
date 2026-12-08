/**
 * Where a piece, a note or a die put out of sight by the master is kept.
 *
 * Kept where it stood, only under a place no view of the table draws: whatever brings it back sets
 * it down exactly where the master left it. A version that has never heard of the place lists what
 * is in it with the room's shared things, which is where it lists any place it does not know.
 */
export const CONCEALED_LOCATION = 'concealed';

/** The kind of the place a table keeps the blocks and covers put out of sight, as it is synced. */
export const BOARD_STASH_ALIAS = 'board-stash';

/**
 * Whether a thing is out of sight just now: moved to the concealed place, or kept in the place its
 * table keeps what is out of sight. Read from the names alone, so that what draws a recording apart
 * from the room, which holds none of the room's objects, may ask it too.
 */
export function isPutOutOfSight(object: {
  readonly parent?: unknown;
  readonly location?: { readonly name?: unknown };
}): boolean {
  if (object.location?.name === CONCEALED_LOCATION) return true;
  const parent = object.parent;
  return (
    typeof parent === 'object' && parent !== null && 'aliasName' in parent && parent.aliasName === BOARD_STASH_ALIAS
  );
}

/** Something that may be put out of sight, or held in something that is, read from the names alone. */
export interface PlacedThing {
  readonly parent?: unknown;
  readonly location?: { readonly name?: unknown };
  readonly owner?: unknown;
}

/** The seat a question about what is out of sight is asked for. */
export interface SightSeat {
  readonly userId: string;
  readonly isGameMaster: boolean;
}

/** How far up the things a thing is held in are followed, past which a loop is taken to be one. */
const MOST_HOLDERS = 64;

/** The thing and the things it is held in, the nearest first. */
function heldIn(object: object): PlacedThing[] {
  const chain: PlacedThing[] = [];
  let thing: unknown = object;
  while (chain.length < MOST_HOLDERS && isPlacedThing(thing)) {
    chain.push(thing);
    thing = thing.parent;
  }
  return chain;
}

/**
 * What keeps a thing out of sight: the thing itself where it is put out of sight, or else the nearest
 * of the things it is held in that is, as the deck a card lies in or the piece a row of its sheet
 * belongs to; null where neither it nor anything it is held in is out of sight.
 */
export function outOfSightHolderOf(object: object): PlacedThing | null {
  return heldIn(object).find((thing) => isPutOutOfSight(thing)) ?? null;
}

/**
 * Whether a seat knows of a thing, however the master may have put it out of sight: always where
 * neither it nor anything it is held in is out of sight, and otherwise at the game master's seat, and
 * at the seat that owns it or anything it is held in, whose it stays while it is away.
 */
export function knowsOfOutOfSight(object: object, seat: SightSeat): boolean {
  const chain = heldIn(object);
  if (seat.isGameMaster || !chain.some((thing) => isPutOutOfSight(thing))) return true;
  return seat.userId.length > 0 && chain.some((thing) => thing.owner === seat.userId);
}

function isPlacedThing(thing: unknown): thing is PlacedThing {
  return typeof thing === 'object' && thing !== null;
}
