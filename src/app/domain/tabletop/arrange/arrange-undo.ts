import type { GameCharacter } from '@axe/domain/character/game-character';
import { ON_PLACE_PX } from '@axe/domain/tabletop/move/piece-on-grid';
import { benchIdOf, surfaceKeyOf } from '@axe/domain/tabletop/table-surface';

/**
 * Where a piece stands: its place on the table, the surface it is on, and its height. What is told of it
 * besides is put back with it: whereabouts it is, as on the table or put away, the bench it waits on, how
 * high it flies, and which way it faces.
 */
export interface PiecePlace {
  readonly x: number;
  readonly y: number;
  readonly surface?: string;
  readonly z: number;
  readonly name?: string;
  readonly bench?: string;
  readonly altitude?: number;
  readonly rotate?: number;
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
    if (!current || !isSamePlace(current, change.after)) continue;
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
    if (now && !(isSamePlace(was, now) && was.altitude === now.altitude && was.rotate === now.rotate))
      changes.push({ identifier, before: was, after: now });
  }
  return changes;
}

/** A piece's place, with all that is put back with it. */
export function piecePlaceOf(
  piece: Pick<GameCharacter, 'location' | 'posZ' | 'altitude' | 'rotate'>
): PiecePlace & { readonly name: string } {
  const { name, x, y } = piece.location;
  const surface = surfaceKeyOf(piece);
  const bench = benchIdOf(piece);
  return {
    name,
    x,
    y,
    z: Number(piece.posZ) || 0,
    altitude: piece.altitude,
    rotate: Number(piece.rotate) || 0,
    ...(surface === 'floor' ? {} : { surface }),
    ...(bench ? { bench } : {}),
  };
}

/** Puts a piece where {@link piecePlaceOf} found it. */
export function standAtPlace(piece: GameCharacter, place: PiecePlace): void {
  const { name, x, y, z, surface, bench, altitude, rotate } = place;
  piece.location = {
    name: name ?? piece.location.name,
    x,
    y,
    ...(surface ? { surface } : {}),
    ...(bench ? { bench } : {}),
  };
  piece.posZ = z;
  if (altitude !== undefined && piece.altitude !== altitude) piece.altitude = altitude;
  if (rotate !== undefined && Number(piece.rotate) !== rotate) piece.rotate = rotate;
  piece.update();
}

/** Whether two places are one, whichever way a piece faces there and however high it flies. */
export function isSamePlace(a: PiecePlace, b: PiecePlace): boolean {
  return (
    (a.name ?? '') === (b.name ?? '') &&
    (a.bench ?? '') === (b.bench ?? '') &&
    Math.abs(a.x - b.x) <= ON_PLACE_PX &&
    Math.abs(a.y - b.y) <= ON_PLACE_PX &&
    Math.abs(a.z - b.z) <= ON_PLACE_PX &&
    (a.surface ?? '') === (b.surface ?? '')
  );
}
