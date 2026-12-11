import { ON_PLACE_PX } from '@axe/domain/tabletop/move/piece-on-grid';

/** Where a piece stands: its place on the table, the surface it is on, and its height. */
export interface PiecePlace {
  readonly x: number;
  readonly y: number;
  readonly surface?: string;
  readonly z: number;
}

/** A piece's place before it was lined up or shifted and where that left it. */
export interface PlaceChange {
  readonly identifier: string;
  readonly before: PiecePlace;
  readonly after: PiecePlace;
}

/**
 * The places to put pieces back to, undoing a lining up or a shifting: each piece still where it was
 * left, as `now` reads it, goes back to where it was before. A piece somebody has moved since, or
 * one no longer there, is left where it is.
 */
export function placesToPutBack(
  changes: readonly PlaceChange[],
  now: (identifier: string) => PiecePlace | null
): { identifier: string; place: PiecePlace }[] {
  const back: { identifier: string; place: PiecePlace }[] = [];
  for (const change of changes) {
    const current = now(change.identifier);
    if (!current || !samePlace(current, change.after)) continue;
    back.push({ identifier: change.identifier, place: change.before });
  }
  return back;
}

/** The changes from one set of places to another, for the pieces whose place changed. */
export function placeChanges(
  before: ReadonlyMap<string, PiecePlace>,
  after: ReadonlyMap<string, PiecePlace>
): PlaceChange[] {
  const changes: PlaceChange[] = [];
  for (const [identifier, was] of before) {
    const now = after.get(identifier);
    if (now && !samePlace(was, now)) changes.push({ identifier, before: was, after: now });
  }
  return changes;
}

function samePlace(a: PiecePlace, b: PiecePlace): boolean {
  return (
    Math.abs(a.x - b.x) <= ON_PLACE_PX &&
    Math.abs(a.y - b.y) <= ON_PLACE_PX &&
    Math.abs(a.z - b.z) <= ON_PLACE_PX &&
    (a.surface ?? '') === (b.surface ?? '')
  );
}
