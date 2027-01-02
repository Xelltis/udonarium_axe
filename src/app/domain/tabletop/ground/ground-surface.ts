import {
  GROUND_CHUNK_SAMPLES,
  GROUND_HEIGHT_STEP,
  GROUND_SAMPLES_PER_CELL,
  GroundChunkData,
} from '@axe/domain/tabletop/ground/ground-chunk-data';
import {
  GROUND_CHUNK_TREADS,
  GROUND_TREADS_PER_CELL,
  type GroundTread,
  type GroundTreads,
  hasTreads,
  heightAcross,
  NO_TREAD,
  readTreadLook,
  type TreadCorners,
} from '@axe/domain/tabletop/ground/ground-treads';

/** A box of samples, from its top left to its bottom right sample, both taken in. */
export interface SampleBox {
  readonly i0: number;
  readonly j0: number;
  readonly i1: number;
  readonly j1: number;
}

/** The levelled ground of a table, tread by tread, counted in quarters of a cell across and down from the board's top left. */
export interface GroundTreadField {
  /** The tread at a place, or null where the ground is as its samples have it. */
  at(a: number, b: number): GroundTread | null;
  /** How high the tread at a place lies, in cells, or null where there is none. */
  heightAt(a: number, b: number): number | null;
  /** How high the tread at a place stands at its corners where it is one of a slope, or null where it lies flat or there is none. */
  cornersAt(a: number, b: number): TreadCorners | null;
  /** The treads any may lie among, counted as they are. */
  readonly extent: SampleBox;
}

/**
 * The ground of a table, read from its chunks: how high it stands at any point, in cells over the
 * board. Where no chunk is kept the ground is the board itself.
 */
export interface GroundSurface {
  /** Whether the ground is the bare board: no chunk raises, sinks or paints it anywhere. */
  readonly isFlat: boolean;
  /** How high the sample a number of half cells across and down from the board's top left stands, in cells. */
  sampleAt(i: number, j: number): number;
  /**
   * The shares of paint a sample wears, four of them in the order of `GROUND_PAINT_LAYERS`, each out
   * of `GROUND_PAINT_FULL`, or null where it wears none.
   */
  paintAt(i: number, j: number): Uint8Array | null;
  /**
   * How high the ground stands at a point, in cells across and down from the board's top left. Between
   * samples each square of four is read as two triangles split from its top left to its bottom right
   * corner, as the ground is drawn, so a piece stands on the ground the reader sees. Where the ground is
   * levelled it is as high as the tread there, up to its very edge, from which it drops or rises sheer.
   */
  heightAt(x: number, y: number): number;
  /** The levelled ground, or nothing where none is. */
  readonly treads?: GroundTreadField | null;
  /**
   * The samples the ground may stand off the board at, every sample outside standing at 0, or null
   * where it stands on the board everywhere.
   */
  readonly extent: SampleBox | null;
  /**
   * How high the lowest of the samples in a box stands, in cells, or Infinity for a box of none.
   * Missing where it is to be found sample by sample.
   */
  lowestSampleIn?(box: SampleBox): number;
  /**
   * All that shapes the ground in one of its patches, `TOLD_CELLS` cells either way and counted from the board's top left:
   * its heights and its treads, told so that two that are told alike are shaped alike; empty for one nothing is kept in.
   * Missing where the ground is not made of chunks.
   */
  shapeTold?(px: number, py: number): string;
}

/** The ground that rises and sinks nowhere. */
export const FLAT_GROUND: GroundSurface = {
  isFlat: true,
  sampleAt: () => 0,
  paintAt: () => null,
  heightAt: () => 0,
  extent: null,
  lowestSampleIn: (box) => (box.i0 <= box.i1 && box.j0 <= box.j1 ? 0 : Infinity),
};

/** A chunk of heights as a surface keeps it, with the lowest of them once it has been asked for. */
interface KeptHeights {
  readonly cx: number;
  readonly cy: number;
  readonly heights: Int16Array;
  lowest: number | null;
}

/** The key a chunk, or a tread, is kept under in a surface: a number, as it is asked for at every point of the ground. */
function chunkKey(cx: number, cy: number): number {
  return cx * 65536 + cy;
}

/**
 * How high the ground stands under a point of the board, in table pixels from its top left: what lifts
 * the eyes and the lights of what stands there, on the table and in the video of a recording alike.
 */
export function groundHeightPxAt(ground: GroundSurface, gridSize: number, x: number, y: number): number {
  if (ground.isFlat) return 0;
  return ground.heightAt(x / gridSize, y / gridSize) * gridSize;
}

/** How many cells either way a patch of the ground is, that it is told by (see `GroundSurface.shapeTold`). */
export const TOLD_CELLS = 4;
const PATCHES_PER_CHUNK = GROUND_CHUNK_SAMPLES / GROUND_SAMPLES_PER_CELL / TOLD_CELLS;

/** The values of a patch of a chunk one after another as the letters of a text, which is told from another at once. */
function writtenOut(values: Int16Array | Uint8Array, i: number, j: number): string {
  const across = Math.sqrt(values.length);
  const side = across / PATCHES_PER_CHUNK;
  const patch: number[] = [];
  for (let row = j * side; row < (j + 1) * side; row++) {
    for (let at = row * across + i * side; at < row * across + (i + 1) * side; at++) patch.push(values[at]);
  }
  return patch.every((value) => value === 0) ? 'level' : String.fromCharCode(...patch);
}

/** The ground made of the chunks given; a chunk given twice is read as the last of them. */
export function groundSurfaceOf(chunks: Iterable<GroundChunkData>): GroundSurface {
  const byKey = new Map<number, KeptHeights>();
  const paintByKey = new Map<number, Uint8Array>();
  const treadsByKey = new Map<number, { cx: number; cy: number; treads: GroundTreads }>();
  let raised = false;
  for (const chunk of chunks) {
    byKey.set(chunkKey(chunk.cx, chunk.cy), { cx: chunk.cx, cy: chunk.cy, heights: chunk.heights, lowest: null });
    if (chunk.paint) paintByKey.set(chunkKey(chunk.cx, chunk.cy), chunk.paint);
    else paintByKey.delete(chunkKey(chunk.cx, chunk.cy));
    if (hasTreads(chunk.treads) && chunk.cx >= 0 && chunk.cy >= 0) {
      treadsByKey.set(chunkKey(chunk.cx, chunk.cy), { cx: chunk.cx, cy: chunk.cy, treads: chunk.treads });
      raised = true;
    } else treadsByKey.delete(chunkKey(chunk.cx, chunk.cy));
    if (!raised)
      raised = chunk.heights.some((height) => height !== 0) || chunk.paint?.some((share) => share > 0) === true;
  }
  if (!raised) return FLAT_GROUND;
  const paintAt = (i: number, j: number): Uint8Array | null => {
    if (i < 0 || j < 0) return null;
    const cx = Math.floor(i / GROUND_CHUNK_SAMPLES);
    const cy = Math.floor(j / GROUND_CHUNK_SAMPLES);
    const paint = paintByKey.get(chunkKey(cx, cy));
    if (!paint) return null;
    const at = ((j - cy * GROUND_CHUNK_SAMPLES) * GROUND_CHUNK_SAMPLES + (i - cx * GROUND_CHUNK_SAMPLES)) * 4;
    const shares = paint.subarray(at, at + 4);
    return shares.some((share) => share > 0) ? shares : null;
  };
  const sampleAt = (i: number, j: number): number => {
    if (i < 0 || j < 0) return 0;
    const cx = Math.floor(i / GROUND_CHUNK_SAMPLES);
    const cy = Math.floor(j / GROUND_CHUNK_SAMPLES);
    const kept = byKey.get(chunkKey(cx, cy));
    if (!kept) return 0;
    const across = i - cx * GROUND_CHUNK_SAMPLES;
    const down = j - cy * GROUND_CHUNK_SAMPLES;
    return kept.heights[down * GROUND_CHUNK_SAMPLES + across] * GROUND_HEIGHT_STEP;
  };
  const onBoard = [...byKey.values()].filter((kept) => kept.cx >= 0 && kept.cy >= 0);
  const treads = treadFieldOf(treadsByKey, sampleAt);
  const told = new Map<number, string>();
  return {
    isFlat: false,
    sampleAt,
    paintAt,
    heightAt: steppedHeightAt(sampleAt, treads),
    treads,
    extent: extentOf(onBoard),
    lowestSampleIn: (box) => lowestKeptSampleIn(onBoard, byKey, box),
    shapeTold: (px, py) => {
      const key = chunkKey(px, py);
      const before = told.get(key);
      if (before !== undefined) return before;
      const [cx, cy] = [px, py].map((at) => Math.floor(at / PATCHES_PER_CHUNK));
      const chunk = chunkKey(cx, cy);
      const levelled = treadsByKey.get(chunk)?.treads;
      const [i, j] = [px - cx * PATCHES_PER_CHUNK, py - cy * PATCHES_PER_CHUNK];
      const shape = [byKey.get(chunk)?.heights, levelled?.heights, levelled?.looks]
        .map((values) => (values ? writtenOut(values, i, j) : ''))
        .join('/');
      told.set(key, shape);
      return shape;
    },
  };
}

/**
 * How far past its top and its left the levelled ground of a board goes on as it is at its rim, in treads: a cell there
 * of a board of hexes stands half beyond them, where no tread is kept.
 */
const RIM_TREADS = GROUND_TREADS_PER_CELL;

/** The levelled ground of the chunks given, or null where none of them levels any. */
function treadFieldOf(
  byKey: ReadonlyMap<number, { cx: number; cy: number; treads: GroundTreads }>,
  sampleAt: (i: number, j: number) => number
): GroundTreadField | null {
  if (byKey.size < 1) return null;
  const read = <T>(a: number, b: number, of: (treads: GroundTreads, at: number) => T): T | null => {
    if (a < 0 || b < 0) return null;
    const cx = Math.floor(a / GROUND_CHUNK_TREADS);
    const cy = Math.floor(b / GROUND_CHUNK_TREADS);
    const chunk = byKey.get(chunkKey(cx, cy));
    if (!chunk) return null;
    const at = (b - cy * GROUND_CHUNK_TREADS) * GROUND_CHUNK_TREADS + (a - cx * GROUND_CHUNK_TREADS);
    return chunk.treads.heights[at] === NO_TREAD ? null : of(chunk.treads, at);
  };
  const chunks = [...byKey.values()];
  const kept = (a: number, b: number) =>
    read(a, b, ({ heights, looks }, index): GroundTread => ({
      height: heights[index] * GROUND_HEIGHT_STEP,
      ...readTreadLook(looks[index]),
    }));
  const onBoard = (at: number) => (at < 0 && at >= -RIM_TREADS ? 0 : at);
  const firstOf = (chunk: number) => (chunk === 0 ? -RIM_TREADS : chunk * GROUND_CHUNK_TREADS);
  return {
    at: (a, b) => kept(onBoard(a), onBoard(b)),
    cornersAt: slopedCorners(kept, steppedHeightAt(sampleAt, null)),
    heightAt: (a, b) => read(onBoard(a), onBoard(b), ({ heights }, at) => heights[at] * GROUND_HEIGHT_STEP),
    extent: {
      i0: firstOf(Math.min(...chunks.map(({ cx }) => cx))),
      j0: firstOf(Math.min(...chunks.map(({ cy }) => cy))),
      i1: (Math.max(...chunks.map(({ cx }) => cx)) + 1) * GROUND_CHUNK_TREADS - 1,
      j1: (Math.max(...chunks.map(({ cy }) => cy)) + 1) * GROUND_CHUNK_TREADS - 1,
    },
  };
}

/** How high ground stands at a point, in cells: as its tread there lies, and elsewhere as its samples have it. */
export function steppedHeightAt(
  sampleAt: (i: number, j: number) => number,
  treads: GroundTreadField | null | undefined
): (x: number, y: number) => number {
  const between = (x: number, y: number) =>
    heightBetweenSamples(sampleAt, x * GROUND_SAMPLES_PER_CELL, y * GROUND_SAMPLES_PER_CELL);
  if (!treads) return between;
  return (x, y) => {
    const [across, down] = [x * GROUND_TREADS_PER_CELL, y * GROUND_TREADS_PER_CELL];
    const [a, b] = [Math.floor(across), Math.floor(down)];
    const height = treads.heightAt(a, b);
    if (height === null) return between(x, y);
    const corners = treads.cornersAt(a, b);
    return corners ? heightAcross(corners, across - a, down - b) : height;
  };
}

/** How near the end of a slope has to come to what it leads to for the two to meet, in cells. */
const MEETS_WITHIN = 0.05;
/** How much two treads of one slope may differ in how steep they are, in cells from one to the next. */
const LEANS_ALIKE = 0.04;

/**
 * Works out how high the treads of a slope stand at their corners: each leans as the treads of the slope on both
 * sides of it rise, those that meet at a corner meet at one height there, and where the slope comes to level ground
 * the corner is at the height of that.
 */
function slopedCorners(
  at: (a: number, b: number) => GroundTread | null,
  between: (x: number, y: number) => number
): (a: number, b: number) => TreadCorners | null {
  const slopeAt = (a: number, b: number) => {
    const tread = at(a, b);
    return tread?.sloped ? tread.height : null;
  };
  const steepness = (here: number, before: number | null, after: number | null): number => {
    if (before === null || after === null) return before === null ? (after === null ? 0 : after - here) : here - before;
    const [up, on] = [here - before, after - here];
    if (Math.abs(up - on) <= LEANS_ALIKE) return (up + on) / 2;
    return Math.abs(up) < Math.abs(on) ? up : on;
  };
  const cornerOf = (a: number, b: number, height: number, u: number, v: number): number => {
    const across = steepness(height, slopeAt(a - 1, b), slopeAt(a + 1, b));
    const down = steepness(height, slopeAt(a, b - 1), slopeAt(a, b + 1));
    return height + across * (u - 0.5) + down * (v - 0.5);
  };
  const metAt = (i: number, j: number, own: number): number => {
    let [sum, count] = [0, 0];
    for (const [a, b] of [
      [i - 1, j - 1],
      [i, j - 1],
      [i - 1, j],
      [i, j],
    ]) {
      const tread = at(a, b);
      if (tread?.sloped) {
        const height = cornerOf(a, b, tread.height, i - a, j - b);
        if (Math.abs(height - own) > MEETS_WITHIN * 2) continue;
        sum += height;
        count++;
        continue;
      }
      const level = tread?.height ?? between(i / GROUND_TREADS_PER_CELL, j / GROUND_TREADS_PER_CELL);
      if (Math.abs(level - own) <= MEETS_WITHIN) return level;
    }
    return count > 0 ? sum / count : own;
  };
  const known = new Map<number, TreadCorners>();
  return (a, b) => {
    const height = slopeAt(a, b);
    if (height === null) return null;
    const key = chunkKey(a, b);
    const kept = known.get(key);
    if (kept) return kept;
    const corner = (u: number, v: number) => metAt(a + u, b + v, cornerOf(a, b, height, u, v));
    const corners: TreadCorners = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    known.set(key, corners);
    return corners;
  };
}

/** The samples the chunks kept on the board cover, from the top left of the first to the bottom right of the last. */
function extentOf(kept: readonly KeptHeights[]): SampleBox | null {
  if (kept.length < 1) return null;
  const last = GROUND_CHUNK_SAMPLES - 1;
  return {
    i0: Math.min(...kept.map((chunk) => chunk.cx)) * GROUND_CHUNK_SAMPLES,
    j0: Math.min(...kept.map((chunk) => chunk.cy)) * GROUND_CHUNK_SAMPLES,
    i1: Math.max(...kept.map((chunk) => chunk.cx)) * GROUND_CHUNK_SAMPLES + last,
    j1: Math.max(...kept.map((chunk) => chunk.cy)) * GROUND_CHUNK_SAMPLES + last,
  };
}

/** The lowest height a chunk keeps, in steps, worked out the first time it is asked for. */
function lowestOfChunk(kept: KeptHeights): number {
  kept.lowest ??= kept.heights.reduce((lowest, height) => Math.min(lowest, height), Infinity);
  return kept.lowest;
}

/** The lowest of a chunk's samples inside a box, in steps, or Infinity where the box misses the chunk. */
function lowestOfChunkIn(kept: KeptHeights, box: SampleBox): number {
  const left = kept.cx * GROUND_CHUNK_SAMPLES;
  const top = kept.cy * GROUND_CHUNK_SAMPLES;
  const last = GROUND_CHUNK_SAMPLES - 1;
  const a0 = Math.max(box.i0, left) - left;
  const a1 = Math.min(box.i1, left + last) - left;
  const b0 = Math.max(box.j0, top) - top;
  const b1 = Math.min(box.j1, top + last) - top;
  if (a0 > a1 || b0 > b1) return Infinity;
  if (a0 === 0 && b0 === 0 && a1 === last && b1 === last) return lowestOfChunk(kept);
  let lowest = Infinity;
  for (let b = b0; b <= b1; b++) {
    for (let a = a0; a <= a1; a++) lowest = Math.min(lowest, kept.heights[b * GROUND_CHUNK_SAMPLES + a]);
  }
  return lowest;
}

/**
 * The lowest of the samples in a box, in cells, from the chunks kept on the board: a chunk wholly in
 * the box by the lowest it keeps, one partly in it sample by sample, and any sample off the board or
 * in no chunk at 0. The chunks the box reaches are looked up one by one, or, where the box reaches
 * more chunks than are kept, the kept ones are gone over instead.
 */
function lowestKeptSampleIn(
  onBoard: readonly KeptHeights[],
  byKey: ReadonlyMap<number, KeptHeights>,
  box: SampleBox
): number {
  if (!(box.i0 <= box.i1 && box.j0 <= box.j1)) return Infinity;
  let lowest = box.i0 < 0 || box.j0 < 0 ? 0 : Infinity;
  const inside = { i0: Math.max(0, box.i0), j0: Math.max(0, box.j0), i1: box.i1, j1: box.j1 };
  if (!(inside.i0 <= inside.i1 && inside.j0 <= inside.j1)) return lowest;
  const cx0 = Math.floor(inside.i0 / GROUND_CHUNK_SAMPLES);
  const cy0 = Math.floor(inside.j0 / GROUND_CHUNK_SAMPLES);
  const cx1 = Math.floor(inside.i1 / GROUND_CHUNK_SAMPLES);
  const cy1 = Math.floor(inside.j1 / GROUND_CHUNK_SAMPLES);
  const reached = (cx1 - cx0 + 1) * (cy1 - cy0 + 1);
  const found = reached > onBoard.length ? keptAmong(onBoard, cx0, cy0, cx1, cy1) : keptAt(byKey, cx0, cy0, cx1, cy1);
  for (const kept of found) lowest = Math.min(lowest, lowestOfChunkIn(kept, inside) * GROUND_HEIGHT_STEP);
  return found.length < reached ? Math.min(lowest, 0) : lowest;
}

/** The chunks kept from one corner chunk to another, gone over one by one. */
function keptAmong(onBoard: readonly KeptHeights[], cx0: number, cy0: number, cx1: number, cy1: number): KeptHeights[] {
  return onBoard.filter((kept) => kept.cx >= cx0 && kept.cx <= cx1 && kept.cy >= cy0 && kept.cy <= cy1);
}

/** The chunks kept from one corner chunk to another, looked up by place. */
function keptAt(
  byKey: ReadonlyMap<number, KeptHeights>,
  cx0: number,
  cy0: number,
  cx1: number,
  cy1: number
): KeptHeights[] {
  const found: KeptHeights[] = [];
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const kept = byKey.get(chunkKey(cx, cy));
      if (kept) found.push(kept);
    }
  }
  return found;
}

/**
 * The height at a point counted in samples, from the four samples round it, read as the triangle of
 * them it lies in: the square is split along the line from its top left to its bottom right corner.
 */
export function heightBetweenSamples(sampleAt: (i: number, j: number) => number, si: number, sj: number): number {
  const i = Math.floor(si);
  const j = Math.floor(sj);
  const fx = si - i;
  const fy = sj - j;
  const topLeft = sampleAt(i, j);
  const bottomRight = sampleAt(i + 1, j + 1);
  if (fx >= fy) {
    const topRight = sampleAt(i + 1, j);
    return topLeft + fx * (topRight - topLeft) + fy * (bottomRight - topRight);
  }
  const bottomLeft = sampleAt(i, j + 1);
  return topLeft + fy * (bottomLeft - topLeft) + fx * (bottomRight - bottomLeft);
}

/** The lowest of the samples in a box read one by one, for a surface that cannot tell it otherwise. */
export function lowestSampleOneByOne(sampleAt: (i: number, j: number) => number, box: SampleBox): number {
  let lowest = Infinity;
  for (let j = box.j0; j <= box.j1; j++) {
    for (let i = box.i0; i <= box.i1; i++) lowest = Math.min(lowest, sampleAt(i, j));
  }
  return lowest;
}

/**
 * Visits the points on the edges of a box, counted in samples, at which the ground can turn: its
 * corners, where each edge crosses a line between samples, and where it crosses the diagonal each
 * square of samples is split along. Between them the ground along an edge runs straight.
 */
function visitEdgePoints(
  i0: number,
  j0: number,
  i1: number,
  j1: number,
  visit: (si: number, sj: number) => void
): void {
  for (const j of [j0, j1]) {
    visit(i0, j);
    visit(i1, j);
    for (let i = Math.ceil(i0); i <= i1; i++) visit(i, j);
    for (let k = Math.ceil(i0 - j); k <= i1 - j; k++) visit(j + k, j);
  }
  for (const i of [i0, i1]) {
    for (let j = Math.ceil(j0); j <= j1; j++) visit(i, j);
    for (let k = Math.ceil(i - j1); k <= i - j0; k++) visit(i, i - k);
  }
}

/** How far a thing may stand out over the edge of levelled ground and yet stand on it, in cells, and as a share of its side. */
const OVERHANG_CELLS = 0.26;
const OVERHANG_SHARE = 0.3;

/**
 * How high the lowest of the ground stands, in cells, under a box that reaches over any that is levelled, or null for
 * one that reaches over none. What stands out a little over an edge stands on the ground it mostly stands on, and does
 * not sink to the foot of the drop: the ground is read a little in from the sides of the box.
 */
function lowestOverTreads(ground: GroundSurface, x: number, y: number, width: number, depth: number): number | null {
  const { treads } = ground;
  if (!treads || ![x, y, width, depth].every(Number.isFinite)) return null;
  const insetOf = (side: number) => Math.min(OVERHANG_CELLS, Math.max(0, side) * OVERHANG_SHARE);
  const [insetX, insetY] = [insetOf(width), insetOf(depth)];
  const box = { x0: x + insetX, y0: y + insetY, x1: x + width - insetX, y1: y + depth - insetY };
  const { extent } = treads;
  const from = (at: number) => Math.floor(at * GROUND_TREADS_PER_CELL + 1e-6);
  const to = (at: number, first: number) => Math.max(first, Math.ceil(at * GROUND_TREADS_PER_CELL - 1e-6) - 1);
  const [a0, b0] = [from(box.x0), from(box.y0)];
  const [a1, b1] = [to(box.x1, a0), to(box.y1, b0)];
  if (a1 < extent.i0 || a0 > extent.i1 || b1 < extent.j0 || b0 > extent.j1) return null;
  let lowest = Infinity;
  let isLevelled = false;
  let isBare = a0 < extent.i0 || b0 < extent.j0 || a1 > extent.i1 || b1 > extent.j1;
  for (let b = Math.max(b0, extent.j0); b <= Math.min(b1, extent.j1); b++) {
    for (let a = Math.max(a0, extent.i0); a <= Math.min(a1, extent.i1); a++) {
      const height = treads.heightAt(a, b);
      if (height === null) isBare = true;
      else {
        isLevelled = true;
        lowest = Math.min(lowest, height);
      }
    }
  }
  if (!isLevelled) return null;
  if (!isBare) return lowest;
  // Where some of what it stands on is as the samples have it, that is read at the corners of its squares, which the
  // triangles of the ground run straight between.
  const reach = ground.extent;
  const inside = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
  const last = {
    a: reach ? Math.max(extent.i1, (reach.i1 + 1) * 2) : extent.i1,
    b: reach ? Math.max(extent.j1, (reach.j1 + 1) * 2) : extent.j1,
  };
  if (a0 < 0 || b0 < 0 || a1 > last.a || b1 > last.b) lowest = Math.min(lowest, 0);
  const between = steppedHeightAt(ground.sampleAt, null);
  for (let b = Math.max(0, b0); b <= Math.min(b1, last.b); b++) {
    for (let a = Math.max(0, a0); a <= Math.min(a1, last.a); a++) {
      if (treads.heightAt(a, b) !== null) continue;
      for (const px of [a, a + 1]) {
        for (const py of [b, b + 1]) {
          const at = {
            x: inside(px / GROUND_TREADS_PER_CELL, box.x0, box.x1),
            y: inside(py / GROUND_TREADS_PER_CELL, box.y0, box.y1),
          };
          lowest = Math.min(lowest, between(at.x, at.y));
        }
      }
    }
  }
  return lowest;
}

/**
 * How far the ground under a box of the board lifts what stands on it, in table pixels: the lowest the
 * ground stands anywhere in the box, so that a block stood on uneven ground sinks into the rise rather
 * than hanging over the dip. The ground is flat across each triangle of samples, so the lowest is at a
 * sample inside the box or at a point where its edges cross the triangles. Beyond the samples the
 * ground may stand off the board at, and the sample on from them where it slopes back to the board,
 * it stands at 0, so only the part of the box over them is read, and a block reaching past them is
 * weighed in a moment however vast it is.
 */
export function lowestGroundPxIn(
  ground: GroundSurface,
  gridSize: number,
  x: number,
  y: number,
  width: number,
  height: number
): number {
  if (ground.isFlat || !(gridSize > 0)) return 0;
  const levelled = lowestOverTreads(ground, x / gridSize, y / gridSize, width / gridSize, height / gridSize);
  if (levelled !== null) return levelled * gridSize;
  const perPx = GROUND_SAMPLES_PER_CELL / gridSize;
  const i0 = x * perPx;
  const j0 = y * perPx;
  const i1 = i0 + (width > 0 ? width * perPx : 0);
  const j1 = j0 + (height > 0 ? height * perPx : 0);
  if ([i0, j0, i1, j1].some(Number.isNaN)) return 0;
  const extent = ground.extent;
  if (extent === null) return 0;
  const reach = { i0: extent.i0 - 1, j0: extent.j0 - 1, i1: extent.i1 + 1, j1: extent.j1 + 1 };
  let lowest = i0 < reach.i0 || j0 < reach.j0 || i1 > reach.i1 || j1 > reach.j1 ? 0 : Infinity;
  const box: SampleBox = {
    i0: Math.max(i0, reach.i0),
    j0: Math.max(j0, reach.j0),
    i1: Math.min(i1, reach.i1),
    j1: Math.min(j1, reach.j1),
  };
  if (!(box.i0 <= box.i1 && box.j0 <= box.j1)) return lowest * gridSize;
  const samples: SampleBox = {
    i0: Math.ceil(box.i0),
    j0: Math.ceil(box.j0),
    i1: Math.floor(box.i1),
    j1: Math.floor(box.j1),
  };
  if (samples.i0 <= samples.i1 && samples.j0 <= samples.j1) {
    lowest = Math.min(lowest, ground.lowestSampleIn?.(samples) ?? lowestSampleOneByOne(ground.sampleAt, samples));
  }
  visitEdgePoints(box.i0, box.j0, box.i1, box.j1, (si, sj) => {
    lowest = Math.min(lowest, heightBetweenSamples(ground.sampleAt, si, sj));
  });
  return lowest * gridSize;
}

/**
 * How far the ground lifts a block on the floor, in table pixels: the lowest it stands under the box
 * the block's footprint covers as it is turned about its middle. A block turned a quarter is read
 * over its footprint exactly; one turned off the square over the box squared up round it, so that it
 * sinks a little into a rise beside it rather than hanging over a dip under it.
 */
export function groundLiftOfBlock(
  ground: GroundSurface,
  gridSize: number,
  block: {
    readonly location: { readonly x: number; readonly y: number };
    readonly width: number;
    readonly depth: number;
    readonly rotate?: number;
  }
): number {
  const width = block.width * gridSize;
  const depth = block.depth * gridSize;
  const turn = (((block.rotate ?? 0) % 180) + 180) % 180;
  if (turn === 0 || !Number.isFinite(turn)) {
    return lowestGroundPxIn(ground, gridSize, block.location.x, block.location.y, width, depth);
  }
  const radians = (turn * Math.PI) / 180;
  const across = Math.abs(width * Math.cos(radians)) + Math.abs(depth * Math.sin(radians));
  const down = Math.abs(width * Math.sin(radians)) + Math.abs(depth * Math.cos(radians));
  const middleX = block.location.x + width / 2;
  const middleY = block.location.y + depth / 2;
  return lowestGroundPxIn(ground, gridSize, middleX - across / 2, middleY - down / 2, across, down);
}

/** How low and how high the ground stands under a box of the board, in cells, from one corner of the box to the other. */
export function groundRangeOver(
  ground: GroundSurface,
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number }
): { readonly lowest: number; readonly highest: number } {
  let lowest = Infinity;
  let highest = -Infinity;
  const count = (height: number) => {
    lowest = Math.min(lowest, height);
    highest = Math.max(highest, height);
  };
  const visit = (perCell: number, heightAt: (i: number, j: number) => number | null) => {
    for (let i = Math.floor(from.x * perCell); i <= Math.ceil(to.x * perCell); i++) {
      for (let j = Math.floor(from.y * perCell); j <= Math.ceil(to.y * perCell); j++) {
        const height = heightAt(i, j);
        if (height !== null) count(height);
      }
    }
  };
  visit(GROUND_SAMPLES_PER_CELL, ground.sampleAt);
  const { treads } = ground;
  if (treads) visit(GROUND_TREADS_PER_CELL, treads.heightAt);
  return { lowest, highest };
}
