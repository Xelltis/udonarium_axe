import { seededRandom } from '@axe/core/util/seeded-random';
import type { Table3dArea } from '@axe/infrastructure/table-3d/table-3d-port';
import type { WeatherHeights } from '@axe/infrastructure/table-3d/weather/weather-ground';

/** A stretch of the board, in table pixels: from its left and its top to its right and its foot. */
export interface Stretch {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly foot: number;
}

/** A stretch drawn for the area it belongs to. */
export interface OwnedStretch extends Stretch {
  readonly area: Table3dArea;
}

/** The stretch an area covers. */
export function stretchOf({ left, top, width, height }: Table3dArea): Stretch {
  return { left, top, right: left + width, foot: top + height };
}

/** What is left of a stretch with another cut out of it: up to four stretches round the hole. */
function without(whole: Stretch, hole: Stretch): Stretch[] {
  const left = Math.max(whole.left, hole.left);
  const right = Math.min(whole.right, hole.right);
  const top = Math.max(whole.top, hole.top);
  const foot = Math.min(whole.foot, hole.foot);
  if (left >= right || top >= foot) return [whole];
  return [
    { left: whole.left, top: whole.top, right: whole.right, foot: top },
    { left: whole.left, top: foot, right: whole.right, foot: whole.foot },
    { left: whole.left, top, right: left, foot },
    { left: right, top, right: whole.right, foot },
  ].filter((part) => part.right > part.left && part.foot > part.top);
}

/**
 * The areas of one kind as stretches of which no two lie over each other, the first of two that do
 * keeping what they share: drawn over one another, what is half seen through would show twice as thick.
 */
export function apartFrom(areas: readonly Table3dArea[]): OwnedStretch[] {
  const taken: OwnedStretch[] = [];
  for (const area of areas) {
    let left: Stretch[] = [stretchOf(area)];
    for (const other of taken) {
      if (left.length === 0) break;
      left = left.flatMap((part) => without(part, other));
    }
    taken.push(...left.map((part) => ({ ...part, area })));
  }
  return taken;
}

/** How many numbers each corner of the ground under an area is told with: where it is, and the area it belongs to. */
export interface LaidGround {
  /** x to the east, y up, z to the south, three to a corner. */
  readonly points: Float32Array;
  /** The middle of the area and half its width and depth, four to a corner. */
  readonly about: Float32Array;
  /** How thick the area is laid, one to a corner. */
  readonly thick: Float32Array;
}

type Corner = readonly [x: number, y: number, z: number];

/** Cuts a flat shape off along a line across the board, keeping what lies on the side given. */
function cutAlong(shape: readonly Corner[], axis: 0 | 2, at: number, keepsBelow: boolean): Corner[] {
  const inside = (corner: Corner) => (keepsBelow ? corner[axis] <= at : corner[axis] >= at);
  const kept: Corner[] = [];
  shape.forEach((corner, index) => {
    const before = shape[(index + shape.length - 1) % shape.length];
    if (inside(corner) !== inside(before)) {
      const share = (at - before[axis]) / (corner[axis] - before[axis]);
      kept.push([0, 1, 2].map((n) => before[n] + (corner[n] - before[n]) * share) as unknown as Corner);
    }
    if (inside(corner)) kept.push(corner);
  });
  return kept;
}

/** The ground sorted for being cut up, which is done once for as long as it stays as it is. */
export interface SortedGround {
  readonly points: ArrayLike<number>;
  readonly triangles: ArrayLike<number>;
  /** From where to where each triangle goes: its left, its top, its right and its foot. */
  readonly boxes: Float32Array;
  readonly whole: Stretch;
  /** The triangles lying about each part of the ground, `SORTED_INTO` parts across and as many down. */
  readonly about: readonly (readonly number[])[];
}

/** How many parts across, and as many down, the ground is sorted into. */
const SORTED_INTO = 24;

/** Sorts the triangles of the ground by where they lie, so that an area is cut out of those about it alone. */
export function sortedGround(points: ArrayLike<number>, triangles: ArrayLike<number>): SortedGround {
  const count = Math.floor(triangles.length / 3);
  const boxes = new Float32Array(count * 4);
  const whole = { left: Infinity, top: Infinity, right: -Infinity, foot: -Infinity };
  for (let nth = 0; nth < count; nth++) {
    const corners = [0, 1, 2].map((corner) => triangles[nth * 3 + corner] * 3);
    const xs = corners.map((from) => points[from]);
    const zs = corners.map((from) => points[from + 2]);
    const box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    boxes.set(box, nth * 4);
    whole.left = Math.min(whole.left, box[0]);
    whole.top = Math.min(whole.top, box[1]);
    whole.right = Math.max(whole.right, box[2]);
    whole.foot = Math.max(whole.foot, box[3]);
  }
  const about = Array.from({ length: SORTED_INTO * SORTED_INTO }, (): number[] => []);
  for (let nth = 0; nth < count; nth++) {
    const [left, top, right, foot] = boxes.subarray(nth * 4, nth * 4 + 4);
    for (const part of partsAbout(whole, { left, top, right, foot })) about[part].push(nth);
  }
  return { points, triangles, boxes, whole, about };
}

/** Which parts of the ground a stretch of it reaches into. */
function partsAbout(whole: Stretch, { left, top, right, foot }: Stretch): number[] {
  const nth = (at: number, from: number, to: number) =>
    Math.min(Math.max(Math.floor(((at - from) / Math.max(to - from, 1)) * SORTED_INTO), 0), SORTED_INTO - 1);
  const parts: number[] = [];
  for (let row = nth(top, whole.top, whole.foot); row <= nth(foot, whole.top, whole.foot); row++) {
    for (let column = nth(left, whole.left, whole.right); column <= nth(right, whole.left, whole.right); column++) {
      parts.push(row * SORTED_INTO + column);
    }
  }
  return parts;
}

/**
 * The ground under the stretches given, cut out of the ground of the whole table: every triangle of it
 * that lies under one, cut off along the edges of the stretch, so an area lies over steps and slopes and
 * is no larger than it says.
 */
export function groundUnder(ground: SortedGround, stretches: readonly OwnedStretch[]): LaidGround {
  const points: number[] = [];
  const about: number[] = [];
  const thick: number[] = [];
  const seenFor = new Int32Array(ground.boxes.length / 4).fill(-1);
  const at = (corner: number): Corner => {
    const from = ground.triangles[corner] * 3;
    return [ground.points[from], ground.points[from + 1], ground.points[from + 2]];
  };
  stretches.forEach((stretch, index) => {
    const { area } = stretch;
    const owner = [area.left + area.width / 2, area.top + area.height / 2, area.width / 2, area.height / 2];
    for (const part of partsAbout(ground.whole, stretch)) {
      for (const nth of ground.about[part]) {
        if (seenFor[nth] === index) continue;
        seenFor[nth] = index;
        const shape = cutTo(stretch, [at(nth * 3), at(nth * 3 + 1), at(nth * 3 + 2)], ground.boxes, nth * 4);
        for (let next = 1; next < shape.length - 1; next++) {
          for (const point of [shape[0], shape[next], shape[next + 1]]) {
            points.push(point[0], point[1], point[2]);
            about.push(owner[0], owner[1], owner[2], owner[3]);
            thick.push(area.density);
          }
        }
      }
    }
  });
  return { points: Float32Array.from(points), about: Float32Array.from(about), thick: Float32Array.from(thick) };
}

/** What of a triangle lies within a stretch, by the box it lies in: nothing, the whole of it, or what is left of it. */
function cutTo(
  { left, top, right, foot }: Stretch,
  triangle: readonly Corner[],
  boxes: Float32Array,
  box: number
): readonly Corner[] {
  if (left >= boxes[box + 2] || right <= boxes[box] || top >= boxes[box + 3] || foot <= boxes[box + 1]) return [];
  let shape = triangle;
  if (boxes[box] < left) shape = cutAlong(shape, 0, left, false);
  if (boxes[box + 2] > right) shape = cutAlong(shape, 0, right, true);
  if (boxes[box + 1] < top) shape = cutAlong(shape, 2, top, false);
  if (boxes[box + 3] > foot) shape = cutAlong(shape, 2, foot, true);
  return shape;
}

/** How the areas of a kind cover the board: 0 well outside them, a half along their edges, 1 well inside. */
export interface AreaCover {
  /** Four bytes to a sample, the first of them how far in it is. */
  readonly pixels: Uint8Array;
  readonly across: number;
  readonly down: number;
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** How many samples of the cover there are along a cell, and the most along the board. */
const COVER_PER_CELL = 8;
const MOST_COVER = 1024;
/**
 * How far to either side of an edge the cover turns from none to whole, in cells: short enough of half a
 * cell that an area of a single cell is whole in its middle.
 */
export const EDGE_CELLS = 0.4;

/**
 * How the areas of a kind cover the board, blurred along their outer edges alone: two laid side by side
 * are one cover, with no seam where they meet, and what draws them eats at the edge by it.
 */
export function coverOf(areas: readonly Table3dArea[], cellPx: number): AreaCover {
  const reach = cellPx * EDGE_CELLS;
  const left = Math.min(...areas.map((area) => area.left)) - reach * 2;
  const top = Math.min(...areas.map((area) => area.top)) - reach * 2;
  const right = Math.max(...areas.map((area) => area.left + area.width)) + reach * 2;
  const foot = Math.max(...areas.map((area) => area.top + area.height)) + reach * 2;
  const stepPx = Math.max(cellPx / COVER_PER_CELL, Math.max(right - left, foot - top) / MOST_COVER);
  const across = Math.max(1, Math.ceil((right - left) / stepPx));
  const down = Math.max(1, Math.ceil((foot - top) / stepPx));
  const covered = new Float32Array(across * down);
  for (const area of areas) {
    const columns = samplesWithin(area.left, area.left + area.width, left, stepPx, across);
    const rows = samplesWithin(area.top, area.top + area.height, top, stepPx, down);
    for (let row = rows.from; row <= rows.to; row++) {
      covered.fill(1, row * across + columns.from, row * across + columns.to + 1);
    }
  }
  const radius = Math.max(1, Math.round(reach / stepPx));
  const blurred = blurredAlong(blurredAlong(covered, across, down, radius, 1), across, down, radius, across);
  const pixels = new Uint8Array(across * down * 4);
  blurred.forEach((share, at) => (pixels[at * 4] = Math.round(share * 255)));
  return { pixels, across, down, box: { x: left, y: top, width: across * stepPx, height: down * stepPx } };
}

/** The samples whose middles lie between two places, out of a row of them. */
function samplesWithin(from: number, to: number, start: number, stepPx: number, count: number) {
  return {
    from: Math.max(0, Math.ceil((from - start) / stepPx - 0.5)),
    to: Math.min(count - 1, Math.floor((to - start) / stepPx - 0.5)),
  };
}

/** Evens samples out over those to either side of them, along the rows for a stride of 1 and down the columns for one of a row. */
function blurredAlong(
  samples: Float32Array,
  across: number,
  down: number,
  radius: number,
  stride: number
): Float32Array {
  const evened = new Float32Array(samples.length);
  const along = stride === 1;
  const [lines, length] = along ? [down, across] : [across, down];
  for (let line = 0; line < lines; line++) {
    const first = along ? line * across : line;
    let sum = 0;
    for (let at = -radius; at < length; at++) {
      const enters = at + radius;
      if (enters < length) sum += samples[first + enters * stride];
      const leaves = at - radius - 1;
      if (leaves >= 0) sum -= samples[first + leaves * stride];
      if (at >= 0) evened[first + at * stride] = sum / (radius * 2 + 1);
    }
  }
  return evened;
}

/** How the things of an area are set out over it: strewn about, gathered in clumps, in rows, or as many to each area however large. */
export type Setting =
  | { readonly as: 'strewn'; readonly perCell: number }
  | { readonly as: 'clumps'; readonly perCell: number; readonly cellsPerClump: number; readonly reachPx: number }
  | { readonly as: 'rows'; readonly perCell: number }
  | { readonly as: 'each'; readonly count: number };

/** Where each thing of the areas of a kind stands, and what is told of it. */
export interface Spots {
  readonly count: number;
  /** Where it stands on the ground, and a number of its own from 0 to 1, four to a thing. */
  readonly spot: Float32Array;
  /** Three more numbers of its own, and how thick its area is laid. */
  readonly own: Float32Array;
  /** The middle of its area and half its width and depth. */
  readonly about: Float32Array;
  /** For one of a clump, a number between 0 and 1 its whole clump shares, and how far out in the clump it stands; two unused. */
  readonly clump: Float32Array;
}

/**
 * Sets the things of a kind out over its areas, as many as its thickness asks for and no more than given
 * altogether, each area keeping its share of them. An area sets its own out the same way wherever it is
 * moved, and stands them on the ground as it is there.
 */
export function spotsOver(
  areas: readonly Table3dArea[],
  setting: Setting,
  cellPx: number,
  most: number,
  heights: Heights
): Spots {
  const wanted = areas.map((area) => wantedIn(area, setting, cellPx));
  const all = wanted.reduce((sum, count) => sum + count, 0);
  const share = all > most ? most / all : 1;
  const counts = wanted.map((count) => Math.floor(count * share));
  const count = counts.reduce((sum, one) => sum + one, 0);
  const spot = new Float32Array(count * 4);
  const own = new Float32Array(count * 4);
  const about = new Float32Array(count * 4);
  const clump = new Float32Array(count * 4);
  let at = 0;
  areas.forEach((area, index) => {
    const random = seededRandom(area.seed + 1);
    const place = placerOf(area, setting, cellPx, random, counts[index]);
    for (let nth = 0; nth < counts[index]; nth++, at++) {
      const { x, z, clumpOwn, out } = place(nth);
      clump.set([clumpOwn, out], at * 4);
      spot.set([x, heightAt(heights, x, z), z, random()], at * 4);
      own.set([random(), random(), random(), area.density], at * 4);
      about.set([area.left + area.width / 2, area.top + area.height / 2, area.width / 2, area.height / 2], at * 4);
    }
  });
  return { count, spot, own, about, clump };
}

function wantedIn(area: Table3dArea, setting: Setting, cellPx: number): number {
  if (setting.as === 'each') return setting.count;
  const cells = (area.width * area.height) / (cellPx * cellPx);
  if (setting.as === 'rows') return Math.round(cells * setting.perCell);
  return Math.max(1, Math.round(cells * setting.perCell * area.density));
}

/** Where a thing is set, and what it shares with the others of its clump. */
interface Placed {
  readonly x: number;
  readonly z: number;
  readonly clumpOwn: number;
  readonly out: number;
}

/** How far in from the edge of its area a thing is set at least, in table pixels. */
const INSET_PX = 5;

function placerOf(
  area: Table3dArea,
  setting: Setting,
  cellPx: number,
  random: () => number,
  count: number
): (nth: number) => Placed {
  const inset = Math.min(INSET_PX, area.width / 4, area.height / 4);
  const held = (at: number, from: number, size: number) => Math.min(Math.max(at, from + inset), from + size - inset);
  const anywhere = (): Placed => ({
    x: area.left + inset + random() * (area.width - inset * 2),
    z: area.top + inset + random() * (area.height - inset * 2),
    clumpOwn: 0,
    out: 0,
  });
  if (setting.as === 'rows') {
    const step = cellPx / Math.sqrt(setting.perCell);
    const columns = Math.max(1, Math.round(area.width / step));
    const rows = Math.max(1, Math.ceil(count / columns));
    return (nth) => ({
      x: area.left + (((nth % columns) + 0.5) * area.width) / columns,
      z: area.top + ((Math.floor(nth / columns) + 0.5) * area.height) / rows,
      clumpOwn: 0,
      out: 0,
    });
  }
  if (setting.as !== 'clumps') return anywhere;
  const cells = (area.width * area.height) / (cellPx * cellPx);
  const middles = Array.from({ length: Math.max(1, Math.round(cells / setting.cellsPerClump)) }, () => ({
    ...anywhere(),
    clumpOwn: random(),
  }));
  return (nth) => {
    const { x, z, clumpOwn } = middles[nth % middles.length];
    // The first set down in each clump stand nearest its middle, so the large can be the first.
    const out = (Math.floor(nth / middles.length) + random()) / Math.ceil(count / middles.length);
    const away = Math.pow(out, 0.7) * setting.reachPx;
    const turn = random() * Math.PI * 2;
    return {
      x: held(x + Math.cos(turn) * away, area.left, area.width),
      z: held(z + Math.sin(turn) * away, area.top, area.height),
      clumpOwn,
      out,
    };
  };
}

/** The heights of the ground, and where on the board the first of them is read. */
export interface Heights extends WeatherHeights {
  readonly x: number;
  readonly y: number;
}

/** How high the ground stands at a point of the board: at the sample nearest it. */
export function heightAt({ heights, across, down, stepPx, x: left, y: top }: Heights, x: number, z: number): number {
  const column = Math.min(Math.max(Math.floor((x - left) / stepPx), 0), across - 1);
  const row = Math.min(Math.max(Math.floor((z - top) / stepPx), 0), down - 1);
  return heights[(row * across + column) * 4];
}
