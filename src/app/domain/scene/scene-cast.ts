import { generateUuid } from '@axe/core/util/uuid';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { surfaceKeyOf } from '@axe/domain/tabletop/table-surface';

/**
 * Where a scene has a piece stand: its corner across and down the face it stands on, how far off the
 * face it is and how high it flies over that, all in cells, so that it holds on a table whose cells
 * change size; which way it faces, in degrees; and the face, as a location names it, `floor` for the floor.
 */
export interface SceneCastPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly altitude: number;
  readonly rotate: number;
  readonly surface: string;
}

/**
 * A piece in a scene: the mark it goes by (`GameCharacter.sceneKey`), and where it stands, or null for
 * one that is in the scene and stands wherever there is room for it.
 *
 * Nothing of what the piece is is written with it, not even its name, as scenes reach every seat while
 * some of the pieces in them are kept from the players.
 */
export interface SceneCastMember {
  readonly key: string;
  readonly place: SceneCastPlace | null;
}

/**
 * The pieces in a scene, or null where the scene leaves every piece where it stands, as one does that
 * says nothing of them or nothing this version can read. A scene nobody is in has none.
 */
export function sceneCastOf(value: unknown): SceneCastMember[] | null {
  const written = `${value ?? ''}`.trim();
  if (written.length < 1) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(written);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const members: SceneCastMember[] = [];
  const seen = new Set<string>();
  for (const entry of parsed) {
    const member = memberOf(entry);
    if (!member || seen.has(member.key)) continue;
    seen.add(member.key);
    members.push(member);
  }
  return members;
}

/** The pieces in a scene as the scene holds them, each number kept to a thousandth. */
export function writeSceneCast(members: readonly SceneCastMember[]): string {
  return JSON.stringify(
    members.map(({ key, place }) => {
      if (!place) return { k: key };
      return {
        k: key,
        x: rounded(place.x),
        y: rounded(place.y),
        ...(rounded(place.z) !== 0 ? { z: rounded(place.z) } : {}),
        ...(rounded(place.altitude) !== 0 ? { h: rounded(place.altitude) } : {}),
        ...(rounded(place.rotate) !== 0 ? { r: rounded(place.rotate) } : {}),
        ...(place.surface !== 'floor' ? { s: place.surface } : {}),
      };
    })
  );
}

/** Where a piece stands now, as a scene takes it down, on a table with cells `cellPx` across. */
export function scenePlaceOf(
  piece: Pick<GameCharacter, 'location' | 'posZ' | 'altitude' | 'rotate'>,
  cellPx: number
): SceneCastPlace {
  const cell = cellPx > 0 ? cellPx : 1;
  return {
    x: piece.location.x / cell,
    y: piece.location.y / cell,
    z: piece.posZ / cell,
    altitude: piece.altitude,
    rotate: Number(piece.rotate) || 0,
    surface: surfaceKeyOf(piece),
  };
}

/**
 * The marks a scene names pieces by, in the order given: the one each has already, or a new one
 * written onto it. Of two with one mark, as a piece copied by a version that knows nothing of marks
 * leaves behind, the second is given its own.
 */
export function markForScenes(pieces: readonly GameCharacter[], everyPiece: readonly GameCharacter[]): string[] {
  const taken = new Set(everyPiece.map((piece) => piece.sceneKey).filter((key) => key));
  const given = new Set<string>();
  return pieces.map((piece) => {
    if (!piece.sceneKey || given.has(piece.sceneKey)) piece.sceneKey = freshKey(taken);
    taken.add(piece.sceneKey);
    given.add(piece.sceneKey);
    return piece.sceneKey;
  });
}

/** The pieces a scene names, by the mark it names them by; the first in the room where two have one mark. */
export function piecesByKey(pieces: readonly GameCharacter[]): Map<string, GameCharacter> {
  const named = new Map<string, GameCharacter>();
  for (const piece of pieces) if (piece.sceneKey && !named.has(piece.sceneKey)) named.set(piece.sceneKey, piece);
  return named;
}

/**
 * Those of some pieces a scene has in it, in the order it names them, or null where it leaves every piece
 * where it stands. One it names that is not among them is passed over.
 */
export function piecesOfScene(
  scene: { readonly castMembers: unknown },
  pieces: readonly GameCharacter[]
): GameCharacter[] | null {
  const members = sceneCastOf(scene.castMembers);
  if (members === null) return null;
  const named = piecesByKey(pieces);
  return members.flatMap(({ key }) => named.get(key) ?? []);
}

const KEY_LENGTH = 8;

/** A mark for a piece to go by in scenes that none of those taken is. */
export function freshKey(taken: ReadonlySet<string>): string {
  for (;;) {
    const key = generateUuid().replaceAll('-', '').slice(0, KEY_LENGTH);
    if (!taken.has(key)) return key;
  }
}

function memberOf(entry: unknown): SceneCastMember | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const { k, x, y, z, h, r, s } = entry as Record<string, unknown>;
  if (typeof k !== 'string' || k.length < 1) return null;
  if (!isPlaced(x) || !isPlaced(y)) return { key: k, place: null };
  return {
    key: k,
    place: {
      x,
      y,
      z: isPlaced(z) ? z : 0,
      altitude: isPlaced(h) ? h : 0,
      rotate: isPlaced(r) ? r : 0,
      surface: typeof s === 'string' && s.length > 0 ? s : 'floor',
    },
  };
}

function isPlaced(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function rounded(value: number): number {
  return Math.round(value * 1000) / 1000;
}
