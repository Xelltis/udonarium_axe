import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/** Where a piece stood as a hand took it up: the corner it is placed by, in table px, and how high it stood. */
export interface HeldPlace {
  readonly x: number;
  readonly y: number;
  readonly posZ: number;
}

/** Where a piece stands now, to be held to while a hand carries it elsewhere. */
export function heldPlaceOf(piece: TabletopObject): HeldPlace {
  return { x: piece.location.x, y: piece.location.y, posZ: piece.posZ };
}

/**
 * The piece as it would be read standing at a place: everything it is, but where it stands and how high.
 *
 * What it is it takes from the piece itself, which it is made over, so that a change to the piece is read
 * through it too; only the place is its own. It is for reading, as the eyes and the lights of a table are
 * worked out from it: anything written to it is lost.
 */
export function standingAt<T extends TabletopObject>(piece: T, place: HeldPlace): T {
  return Object.create(piece, {
    location: { value: { ...piece.location, x: place.x, y: place.y }, enumerable: true },
    posZ: { value: place.posZ, enumerable: true },
  }) as T;
}
