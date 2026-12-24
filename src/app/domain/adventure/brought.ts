import type { GameCharacter } from '@axe/domain/character/game-character';

/** What an adventure changes of a piece somebody brings of their own, besides where it stands. */
const CHANGED = [
  'partyIdentifier',
  'rulesKey',
  'autoPlay',
  'downed',
  'prone',
  'visionRange',
  'lightEnabled',
  'lightPreset',
  'lightBrightRadius',
  'lightDimRadius',
  'lightColor',
  'lightAngle',
  'lightPitch',
  'lightAnimation',
  'mountable',
  'ridingOn',
  'rideSeat',
] as const satisfies readonly (keyof GameCharacter)[];
type Changed = (typeof CHANGED)[number];

/** A piece somebody brought of their own, as it was before it went down. */
export interface BroughtPiece {
  /** The mark it goes by. */
  readonly mark: string;
  readonly place: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly was: Readonly<Partial<Record<Changed, unknown>>>;
}

/** Takes down how a piece stands before an adventure has its way with it. */
export function takeDownPiece(piece: GameCharacter, mark: string): BroughtPiece {
  const { name: place, x, y } = piece.location;
  return { mark, place, x, y, z: piece.posZ, was: Object.fromEntries(CHANGED.map((key) => [key, piece[key]])) };
}

/** Puts a piece back as it stood, whatever a save has made of the kind of a value left as the piece has it. */
export function giveBackPiece(piece: GameCharacter, { place, x, y, z, was }: BroughtPiece): void {
  for (const key of CHANGED) {
    const value = was[key];
    if (typeof value === typeof piece[key] && value !== piece[key]) Object.assign(piece, { [key]: value });
  }
  piece.location = { ...piece.location, name: place, x, y };
  piece.posZ = z;
}

/** Reads the pieces that were brought, one that says neither which it is nor where it stood left out. */
export function readBrought(raw: unknown): BroughtPiece[] {
  return listIn(raw).flatMap((one) => {
    if (!one || typeof one.mark !== 'string' || typeof one.place !== 'string' || !one.place) return [];
    const [x, y, z] = [one.x, one.y, one.z].map((at) => (Number.isFinite(at) ? Number(at) : 0));
    return [{ mark: one.mark, place: one.place, x, y, z, was: one.was && typeof one.was === 'object' ? one.was : {} }];
  });
}

function listIn(raw: unknown): (Partial<BroughtPiece> | null)[] {
  try {
    const read: unknown = JSON.parse(typeof raw === 'string' && raw ? raw : 'null');
    return Array.isArray(read) ? read : [];
  } catch {
    return [];
  }
}
