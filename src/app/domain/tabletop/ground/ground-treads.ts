import { decodeBytes, encodeBytes } from '@axe/core/util/base64-bytes';

/** How many treads lie along a cell: one every quarter of it, from the board's top left. */
export const GROUND_TREADS_PER_CELL = 4;

/** How many treads a chunk of the ground holds along each side: sixteen cells' worth. */
export const GROUND_CHUNK_TREADS = 64;

/** How many treads a chunk holds in all. */
export const GROUND_CHUNK_TREAD_COUNT = GROUND_CHUNK_TREADS * GROUND_CHUNK_TREADS;

/** What stands for a tread that is not there, the ground being as its samples have it. */
export const NO_TREAD = -32768;

/** What the upright faces of levelled ground are made of, in the order they are kept by. */
export const GROUND_FACES = [
  ...(['rock', 'earth', 'masonry', 'rampart'] as const),
  ...(['timber', 'concrete', 'ice', 'plating', 'underfloor', 'footing', 'mossy'] as const),
] as const;
export type GroundFace = (typeof GROUND_FACES)[number];

/**
 * What a floor laid over the ground stands on, by which ground a floor lies over is told from ground that is shaped:
 * posts under one of boards or mats, and courses of stone under one of stone.
 */
export const FLOOR_FACES: ReadonlySet<GroundFace> = new Set(['underfloor', 'footing']);

/** What marks a tread worn on top by what its faces are made of, as a stair is, over the number of its face. */
const DRESSED = 0x10;
/** What marks a tread of a slope, leaning the way the treads beside it rise, over the number of its face. */
const SLOPED = 0x20;
const FACE_BITS = 0x0f;

/**
 * The levelled ground of a chunk: how high each of its treads lies, flat all over, in steps of
 * `GROUND_HEIGHT_STEP` cells over the board, or `NO_TREAD` where the ground is as its samples have it, and
 * what each is made of (see `treadLookOf`), row by row.
 */
export interface GroundTreads {
  readonly heights: Int16Array;
  readonly looks: Uint8Array;
}

/**
 * A tread as it is read: how high it lies in cells, what its faces are made of, and whether its top is as well. One of
 * a slope is as high as it says at its middle, and leans toward the treads of the slope beside it.
 */
export interface GroundTread {
  readonly height: number;
  readonly face: GroundFace;
  readonly dressed: boolean;
  readonly sloped?: boolean;
}

/** How high a tread of a slope stands at its corners, clockwise from its top left, in cells. */
export type TreadCorners = readonly [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number];

/** How high a tread of a slope stands at a point, told by how far across and down it that is, as shares of its side. */
export function heightAcross([topLeft, topRight, bottomRight, bottomLeft]: TreadCorners, u: number, v: number): number {
  const head = topLeft + (topRight - topLeft) * u;
  return head + (bottomLeft + (bottomRight - bottomLeft) * u - head) * v;
}

/** What a tread is made of, as it is kept. */
export function treadLookOf({ face, dressed, sloped }: Omit<GroundTread, 'height'>): number {
  return GROUND_FACES.indexOf(face) | (dressed ? DRESSED : 0) | (sloped ? SLOPED : 0);
}

/** What a tread is made of, read from what is kept; a face no version here knows is read as rock. */
export function readTreadLook(look: number): Omit<GroundTread, 'height'> {
  const tread = { face: GROUND_FACES[look & FACE_BITS] ?? 'rock', dressed: (look & DRESSED) !== 0 };
  return (look & SLOPED) !== 0 ? { ...tread, sloped: true } : tread;
}

export function noTreads(): GroundTreads {
  return {
    heights: new Int16Array(GROUND_CHUNK_TREAD_COUNT).fill(NO_TREAD),
    looks: new Uint8Array(GROUND_CHUNK_TREAD_COUNT),
  };
}

/** Whether a chunk levels any of its ground. */
export function hasTreads(treads: GroundTreads | null | undefined): treads is GroundTreads {
  return !!treads && treads.heights.some((height) => height !== NO_TREAD);
}

/** The longest run one record holds, and how many bytes a record is: its length, its height, low byte first, and its look. */
const LONGEST_RUN = 256;
const RECORD_BYTES = 4;

/**
 * The treads of a chunk as text: runs of treads alike, row by row, each as long as it goes on. Ground levelled in
 * great stretches, as it mostly is, comes to a few hundred bytes. Nothing levelled is an empty text.
 */
export function encodeGroundTreads(treads: GroundTreads | null | undefined): string {
  if (!hasTreads(treads)) return '';
  const { heights, looks } = treads;
  const bytes: number[] = [];
  const lookAt = (at: number) => (heights[at] === NO_TREAD ? 0 : looks[at]);
  for (let from = 0; from < GROUND_CHUNK_TREAD_COUNT;) {
    const [height, look] = [heights[from], lookAt(from)];
    let to = from + 1;
    while (to < GROUND_CHUNK_TREAD_COUNT && to - from < LONGEST_RUN && heights[to] === height && lookAt(to) === look) {
      to++;
    }
    bytes.push(to - from - 1, height & 0xff, (height >> 8) & 0xff, look);
    from = to;
  }
  return encodeBytes(Uint8Array.from(bytes));
}

/** The treads of a chunk read back from text, or null where the text levels nothing or does not come to a chunk's worth. */
export function decodeGroundTreads(text: string): GroundTreads | null {
  if (!text) return null;
  const bytes = decodeBytes(text, GROUND_CHUNK_TREAD_COUNT * RECORD_BYTES);
  if (bytes.length < RECORD_BYTES || bytes.length % RECORD_BYTES !== 0) return null;
  const heights = new Int16Array(GROUND_CHUNK_TREAD_COUNT);
  const looks = new Uint8Array(GROUND_CHUNK_TREAD_COUNT);
  let at = 0;
  for (let record = 0; record < bytes.length; record += RECORD_BYTES) {
    const to = at + bytes[record] + 1;
    if (to > GROUND_CHUNK_TREAD_COUNT) return null;
    heights.fill(((bytes[record + 1] | (bytes[record + 2] << 8)) << 16) >> 16, at, to);
    looks.fill(bytes[record + 3], at, to);
    at = to;
  }
  const treads = { heights, looks };
  return at === GROUND_CHUNK_TREAD_COUNT && hasTreads(treads) ? treads : null;
}

/** Whether two chunks level the same ground in the same stuff, nothing and treads of nothing alike. */
export function sameTreads(a: GroundTreads | null | undefined, b: GroundTreads | null | undefined): boolean {
  if (!hasTreads(a) || !hasTreads(b)) return !hasTreads(a) && !hasTreads(b);
  for (let at = 0; at < GROUND_CHUNK_TREAD_COUNT; at++) {
    if (a.heights[at] !== b.heights[at]) return false;
    if (a.heights[at] !== NO_TREAD && a.looks[at] !== b.looks[at]) return false;
  }
  return true;
}
