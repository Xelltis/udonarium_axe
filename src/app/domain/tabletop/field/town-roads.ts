import { GridType } from '@axe/domain/tabletop/grid-type';
import type { GroundPatch, MapPoint, MapSize } from '@axe/domain/tabletop/map-blocks';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

/** One street, by where it begins across the board and how wide it is, in cells. */
export interface StreetSpan {
  readonly start: number;
  readonly size: number;
}

/** The streets that run straight across a town's board: those running down it, and those running across. */
export interface TownStreets {
  readonly down: readonly StreetSpan[];
  readonly across: readonly StreetSpan[];
}

/** How far along a street its crossing begins and ends from where it meets another, and where its stop line lies, in cells. */
const CROSSING = { from: 0.14, to: 0.86 } as const;
const STOP_LINE = { from: 1.02, to: 1.13 } as const;
/** How wide a bar of a crossing is and how far it is from one to the next, in cells. */
const BAR = 0.17;
const BAR_PITCH = 0.34;
/** How wide the line down the middle of a street is, how long its dashes are and the gaps between them, in cells. */
const MIDDLE_LINE = 0.07;
const DASH = 0.52;
const GAP = 0.42;
/** How far from the kerb the line along each side of a street lies, and how wide it is, in cells. */
const SIDE_LINE_AT = 0.1;
const SIDE_LINE = 0.045;
/** The shortest stretch between two streets that is marked with crossings, in cells. */
const LEAST_STRETCH = 3;

/** A rectangle along a street: from and to along it, and from and to across it. */
type Mark = readonly [from: number, to: number, left: number, right: number];

/**
 * What is painted along one stretch of a street, from where it leaves one street to where it meets the next:
 * a crossing and a stop line at each end that meets one, on the side people drive up to it, the left; a
 * broken line down the middle and a line along each kerb between them.
 */
function marksAlong(from: number, to: number, street: StreetSpan, meets: readonly [boolean, boolean]): Mark[] {
  const { start: left, size } = street;
  const right = left + size;
  const middle = left + size / 2;
  const isCrossed = to - from >= LEAST_STRETCH;
  const marks: Mark[] = [];
  const ends: number[] = [];
  meets.forEach((isMet, end) => {
    const out = (cells: number) => (end === 0 ? from + cells : to - cells);
    if (!isMet || !isCrossed) {
      ends.push(isMet ? out(CROSSING.from) : out(0));
      return;
    }
    ends.push(out(STOP_LINE.to));
    const span = (near: number, far: number): [number, number] =>
      end === 0 ? [out(near), out(far)] : [out(far), out(near)];
    const bars = Math.floor((size - SIDE_LINE_AT * 2 - BAR) / BAR_PITCH) + 1;
    const first = middle - ((bars - 1) * BAR_PITCH + BAR) / 2;
    for (let bar = 0; bar < bars; bar++) {
      const at = first + bar * BAR_PITCH;
      marks.push([...span(CROSSING.from, CROSSING.to), at, at + BAR]);
    }
    const lane = end === 0 ? [left + SIDE_LINE_AT, middle] : [middle, right - SIDE_LINE_AT];
    marks.push([...span(STOP_LINE.from, STOP_LINE.to), lane[0], lane[1]]);
  });
  const [begins, finishes] = ends;
  if (finishes <= begins) return marks;
  for (const at of [left + SIDE_LINE_AT, right - SIDE_LINE_AT - SIDE_LINE]) {
    marks.push([begins, finishes, at, at + SIDE_LINE]);
  }
  for (let at = begins + GAP / 2; at < finishes - GAP / 2; at += DASH + GAP) {
    marks.push([at, Math.min(at + DASH, finishes), middle - MIDDLE_LINE / 2, middle + MIDDLE_LINE / 2]);
  }
  return marks;
}

/** The stretches of the streets one way that lie between those the other way, and whether each end meets one. */
function stretches(total: number, crossing: readonly StreetSpan[]) {
  const found: { from: number; to: number; meets: [boolean, boolean] }[] = [];
  let from = 0;
  let isMet = false;
  for (const { start, size } of [...crossing].sort((one, other) => one.start - other.start)) {
    if (start > from) found.push({ from, to: start, meets: [isMet, true] });
    from = start + size;
    isMet = true;
  }
  if (total > from) found.push({ from, to: total, meets: [isMet, false] });
  return found;
}

/**
 * Where a point given in cells lies on the ground, which on squares is where it says. The rows or columns
 * of hexes lie closer together than their cells are wide, so there it is where the middle of its street is.
 */
function groundedOn(gridType: GridType): (point: MapPoint) => MapPoint {
  if (gridType === GridType.SQUARE) return (point) => point;
  const at = (x: number, y: number) => cellCentre({ x, y }, { type: gridType, sizePx: 1 });
  const first = at(0, 0);
  const [east, south] = [at(2, 0), at(0, 2)].map(({ x, y }) => ({ x: (x - first.x) / 2, y: (y - first.y) / 2 }));
  const shift = {
    x: (at(0, 1).x - first.x - south.x) / 2,
    y: (at(1, 0).y - first.y - east.y) / 2,
  };
  return ({ x, y }) => ({
    x: first.x + (x - 0.5) * east.x + shift.x,
    y: first.y + (y - 0.5) * south.y + shift.y,
  });
}

/** What is painted on the streets of a town: their middles and sides, and a crossing wherever two of them meet. */
export function roadMarkingsOf(streets: TownStreets, { width, height }: MapSize, gridType: GridType): GroundPatch[] {
  const ground = groundedOn(gridType);
  const patchOf = (x0: number, x1: number, y0: number, y1: number): GroundPatch => {
    const [least, most] = [ground({ x: x0, y: y0 }), ground({ x: x1, y: y1 })];
    return { x: least.x, y: least.y, w: most.x - least.x, h: most.y - least.y };
  };
  const down = stretches(height, streets.across).flatMap(({ from, to, meets }) =>
    streets.down.flatMap((street) => marksAlong(from, to, street, meets).map(([a, b, l, r]) => patchOf(l, r, a, b)))
  );
  // Seen from a street that runs across, what is on the left of one who drives down the other is on the right.
  const across = stretches(width, streets.down).flatMap(({ from, to, meets }) =>
    streets.across.flatMap((street) => {
      const flipped = ({ start, size }: StreetSpan, at: number) => start * 2 + size - at;
      return marksAlong(from, to, street, meets).map(([a, b, l, r]) =>
        patchOf(a, b, flipped(street, r), flipped(street, l))
      );
    })
  );
  return [...down, ...across];
}
