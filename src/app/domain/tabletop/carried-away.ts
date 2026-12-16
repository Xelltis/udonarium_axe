import { ObjectStore } from '@axe/core/sync/object-store';
import { benchIdOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/**
 * Whether what follows a piece is off the table with it: the piece is in the room still, but put
 * away, out of sight or in the graveyard, so that a light or a range fixed to it would otherwise go
 * on standing where the piece stood. Following nothing, or a piece gone from the room, it is where
 * it lies itself.
 */
export function isCarriedAway(carrierIdentifier: string): boolean {
  if (!carrierIdentifier) return false;
  const carrier = ObjectStore.instance.get(carrierIdentifier);
  return carrier instanceof TabletopObject && (!carrier.isVisibleOnTable || benchIdOf(carrier) !== '');
}
