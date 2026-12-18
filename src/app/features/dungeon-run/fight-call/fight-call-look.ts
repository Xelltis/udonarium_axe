import { seededRandom } from '@axe/core/util/seeded-random';

/** Where somebody stands on the two halves that meet, in percent of them, the nearer before the farther. */
export interface StandingPlace {
  /** How far along their middle is, or their left edge for one of the party. */
  readonly left: number;
  /** How tall they are. */
  readonly height: number;
  readonly layer: number;
}

/** A splinter of light thrown out from where the two halves meet, in hundredths of the table's shorter side. */
export interface LightShard {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly width: number;
  readonly height: number;
  /** What it is cut out by. */
  readonly shape: string;
}

/** How far along the first of a whole party stands, right behind where the halves meet, and how much less for each one fewer. */
const FIRST_HERO = 32;
const WHOLE_PARTY = 4;
const FEWER_STEP = 4;

/** How far apart the party stand at most, and how much room they share. */
const HERO_STEP = 9;
const HERO_ROOM = 27;

/** Where the mightiest of the foes stands, over the others. */
const LEADER: StandingPlace = { left: 71, height: 106, layer: 11 };

/** Where the other foes stand behind it: their middle, and how tall they are. */
const BEHIND: readonly (readonly [left: number, height: number])[] = [
  [52, 62],
  [85, 68],
  [60, 84],
  [79, 88],
  [47, 50],
  [88, 46],
];

const SHARDS = 26;

/** The places of a party, whoever goes ahead first, closest to the foes. */
export function heroPlaces(count: number): StandingPlace[] {
  const step = Math.min(HERO_STEP, HERO_ROOM / Math.max(1, count - 1));
  const first = FIRST_HERO - Math.max(0, WHOLE_PARTY - count) * FEWER_STEP;
  return Array.from({ length: count }, (_, at) => ({ left: first - at * step, height: 104, layer: count - at }));
}

/**
 * Which pictures of the foes are shown and where, given how many there are of each kind: the first of the
 * first kind in front, then one of every kind, then more of them for as long as there is room.
 */
export function foePlaces(counts: readonly number[]): (StandingPlace & { readonly kind: number })[] {
  const most = Math.max(0, ...counts);
  const ranks = Array.from({ length: most }, (_, nth) => counts.flatMap((count, kind) => (nth < count ? [kind] : [])));
  const [leader, ...others] = ranks.flat();
  if (leader === undefined) return [];
  const behind = others.slice(0, BEHIND.length).map((kind, at) => {
    const [left, height] = BEHIND[at];
    return { left, height, layer: Math.round(height / 10), kind };
  });
  return [{ ...LEADER, kind: leader }, ...behind];
}

/** The splinters thrown out as the halves meet, the same ones every time. */
export function lightShards(): LightShard[] {
  const random = seededRandom(7);
  const between = (low: number, high: number): number => low + (high - low) * random();
  return Array.from({ length: SHARDS }, () => {
    const angle = between(0, Math.PI * 2);
    const far = between(30, 78);
    const width = between(1.4, 5.5);
    const corners = [0, 33, 66, 100].map(
      (down, at) => `${at % 2 ? between(0, 100) : random() < 0.5 ? 0 : 100}% ${down}%`
    );
    return {
      x: Math.cos(angle) * far,
      y: Math.sin(angle) * far * 0.8,
      turn: between(-260, 260),
      width,
      height: width * between(0.5, 2.2),
      shape: `polygon(${corners.join(',')})`,
    };
  });
}

/** The crack the two halves meet along, as the corners of a jagged sliver in a box a hundred wide and tall. */
export function crackOutline(): string {
  const random = seededRandom(11);
  const left: string[] = [];
  const right: string[] = [];
  for (let y = -4; y < 104; y += 5 + random() * 6) {
    const x = 50 + (random() - 0.5) * 3.2;
    left.push(`${(x - 0.5).toFixed(1)},${y.toFixed(1)}`);
    right.unshift(`${(x + 0.5 + random() * 0.8).toFixed(1)},${y.toFixed(1)}`);
  }
  return [...left, ...right].join(' ');
}

/** How much of the table's breadth a line of big letters may take, in percent. */
const LINE_ACROSS = 87;

/** How big the letters of a line are: as tall as the table lets them be, and together no wider than it. */
export function letterSize(line: string): string {
  const widths = [...line].map((letter) => (letter === ' ' ? 0.4 : letter.charCodeAt(0) < 0x100 ? 0.72 : 1.04));
  const wide = widths.reduce((sum, width) => sum + width, 0);
  return `min(22cqh, ${(LINE_ACROSS / Math.max(1, wide)).toFixed(1)}cqw)`;
}
