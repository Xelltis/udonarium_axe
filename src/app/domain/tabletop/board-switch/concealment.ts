import { SyncObject } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { BOARD_STASH_ALIAS } from '@axe/domain/tabletop/board-switch/concealed-place';
import { knownHere } from '@axe/domain/tabletop/board-switch/my-sight-seat';

/**
 * Where a table keeps the blocks and covers the master has put out of sight.
 *
 * A table draws only what hangs directly under it, so a block moved in here is gone from the view,
 * from the way pieces walk and from what can be seen, and comes back as it was when it is moved out
 * again. It is saved with its table, holding only what the seat saving knows of (`knownHere`): all of
 * it at the master's, none of it at a player's or a guest's but what they own. A version that has
 * never heard of it passes over it, and what it holds with it: out of sight stays out of sight there too.
 */
@SyncObject(BOARD_STASH_ALIAS)
export class BoardStash extends ObjectNode {
  protected override writtenChildren(): readonly ObjectNode[] {
    return this.children.filter((child) => knownHere(child));
  }
}

/** The place a table keeps what is out of sight, or null where it keeps nothing yet. */
export function stashOf(table: ObjectNode | null | undefined): BoardStash | null {
  if (!table) return null;
  for (const child of table.children) if (child instanceof BoardStash) return child;
  return null;
}
