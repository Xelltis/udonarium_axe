/** How many throws a room remembers at each game, newest first. */
export const MINIGAME_HISTORY_LIMIT = 10;

/** Whether a number is one face of a die. */
function isFace(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 6;
}

/**
 * Reads a throw of `count` dice written as `a,b,…`, or null for anything that is not that many faces.
 * A game's throw of a fixed count of dice is read as its own kind of throw.
 */
export function readFaces<Dice extends readonly number[] = number[]>(
  text: unknown,
  count: Dice['length']
): Dice | null {
  const parts = `${text ?? ''}`.split(',').map((part) => Number(part.trim()));
  return parts.length === count && parts.every(isFace) ? (parts as readonly number[] as Dice) : null;
}

/** Writes a throw the way {@link readFaces} reads it. */
export function writeFaces(faces: readonly number[]): string {
  return faces.join(',');
}

/** The throws of `count` dice a room remembers, newest first, read from `a,b;a,b;…`; anything unreadable is left out. */
export function readFacesHistory<Dice extends readonly number[] = number[]>(
  text: unknown,
  count: Dice['length']
): Dice[] {
  return `${text ?? ''}`
    .split(';')
    .map((part) => readFaces<Dice>(part, count))
    .filter((faces): faces is Dice => faces !== null)
    .slice(0, MINIGAME_HISTORY_LIMIT);
}

/** The history with a new throw put first, the oldest dropped past {@link MINIGAME_HISTORY_LIMIT}. */
export function pushFacesHistory(text: unknown, faces: readonly number[]): string {
  return [faces, ...readFacesHistory(text, faces.length)].slice(0, MINIGAME_HISTORY_LIMIT).map(writeFaces).join(';');
}

/**
 * `count` faces from random bytes, read without leaning toward any face: a byte past the last whole
 * multiple of six is passed over. Null when the bytes run out first, which is for the caller to answer
 * with more bytes.
 */
export function facesFromBytes(bytes: ArrayLike<number>, count: number): number[] | null {
  const faces: number[] = [];
  for (let i = 0; i < bytes.length && faces.length < count; i++) {
    const byte = bytes[i];
    if (byte < 252) faces.push((byte % 6) + 1);
  }
  return faces.length === count ? faces : null;
}

/**
 * Throws `count` dice from a source of random bytes, asking for more bytes until it has enough. A
 * game's throw of a fixed count of dice comes as its own kind of throw.
 */
export function throwFaces<Dice extends readonly number[] = number[]>(
  count: Dice['length'],
  randomBytes: (count: number) => Uint8Array
): Dice {
  let faces: number[] | null = null;
  while (!faces) faces = facesFromBytes(randomBytes(count * 4), count);
  return faces as readonly number[] as Dice;
}
