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
