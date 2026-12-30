import {
  GROUND_CHUNK_SAMPLE_COUNT,
  GROUND_CHUNK_SAMPLES,
  GROUND_HEIGHT_STEP,
  GROUND_SAMPLES_PER_CELL,
  type GroundChunkData,
} from '@axe/domain/tabletop/ground/ground-chunk-data';
import {
  GROUND_CHUNK_TREADS,
  GROUND_TREADS_PER_CELL,
  type GroundTread,
  type GroundTreads,
  hasTreads,
  NO_TREAD,
  noTreads,
  treadLookOf,
} from '@axe/domain/tabletop/ground/ground-treads';

/** A place among the treads of a board, in quarters of a cell across and down from its top left. */
export type TreadPlace = readonly [a: number, b: number];

function keyOf(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

/** Chunks with others in place of those they are, and with those besides that take the place of none. */
export function overlaid(chunks: readonly GroundChunkData[], over: readonly GroundChunkData[]): GroundChunkData[] {
  const byKey = new Map(chunks.map((chunk) => [keyOf(chunk.cx, chunk.cy), chunk]));
  for (const chunk of over) byKey.set(keyOf(chunk.cx, chunk.cy), chunk);
  return [...byKey.values()];
}

/**
 * The chunks that levelling some of the ground changes, made anew: each place given lies as `treadAt` answers for it,
 * or as its samples have it again where that is null. Places off the top or the left of the board are passed over.
 */
export function layTreads(
  chunks: readonly GroundChunkData[],
  places: Iterable<TreadPlace>,
  treadAt: (a: number, b: number) => GroundTread | null
): GroundChunkData[] {
  const held = new Map(chunks.map((chunk) => [keyOf(chunk.cx, chunk.cy), chunk]));
  const changed = new Map<string, { of: GroundChunkData | null; cx: number; cy: number; treads: GroundTreads }>();
  for (const [a, b] of places) {
    if (a < 0 || b < 0) continue;
    const [cx, cy] = [Math.floor(a / GROUND_CHUNK_TREADS), Math.floor(b / GROUND_CHUNK_TREADS)];
    const key = keyOf(cx, cy);
    let chunk = changed.get(key);
    if (!chunk) {
      const of = held.get(key) ?? null;
      const kept = of?.treads;
      const treads = kept ? { heights: kept.heights.slice(), looks: kept.looks.slice() } : noTreads();
      changed.set(key, (chunk = { of, cx, cy, treads }));
    }
    const at = (b - cy * GROUND_CHUNK_TREADS) * GROUND_CHUNK_TREADS + (a - cx * GROUND_CHUNK_TREADS);
    const tread = treadAt(a, b);
    chunk.treads.heights[at] = tread ? Math.round(tread.height / GROUND_HEIGHT_STEP) : NO_TREAD;
    chunk.treads.looks[at] = tread ? treadLookOf(tread) : 0;
  }
  return [...changed.values()].map(({ of, cx, cy, treads }) => ({
    ...{ cx, cy, heights: of?.heights ?? new Int16Array(GROUND_CHUNK_SAMPLE_COUNT), paint: of?.paint ?? null },
    treads: hasTreads(treads) ? treads : null,
  }));
}

/**
 * The chunks that change where the levelled ground round a point is let go of, made anew: the samples there are brought
 * to where the treads lay, so that it stands as it did but at the edges, where the drop becomes a slope. None where
 * nothing is levelled there.
 */
export function meltTreads(
  chunks: readonly GroundChunkData[],
  x: number,
  y: number,
  radius: number
): GroundChunkData[] {
  if (!chunks.some(({ treads }) => hasTreads(treads))) return [];
  const held = new Map(chunks.map((chunk) => [keyOf(chunk.cx, chunk.cy), chunk]));
  const heightAt = (a: number, b: number): number | null => {
    if (a < 0 || b < 0) return null;
    const [cx, cy] = [Math.floor(a / GROUND_CHUNK_TREADS), Math.floor(b / GROUND_CHUNK_TREADS)];
    const treads = held.get(keyOf(cx, cy))?.treads;
    if (!treads) return null;
    const height =
      treads.heights[(b - cy * GROUND_CHUNK_TREADS) * GROUND_CHUNK_TREADS + (a - cx * GROUND_CHUNK_TREADS)];
    return height === NO_TREAD ? null : height;
  };
  const melting: TreadPlace[] = [];
  const first = (at: number) => Math.max(0, Math.floor((at - radius) * GROUND_TREADS_PER_CELL));
  const last = (at: number) => Math.ceil((at + radius) * GROUND_TREADS_PER_CELL);
  for (let b = first(y); b <= last(y); b++) {
    for (let a = first(x); a <= last(x); a++) {
      const middle = [(a + 0.5) / GROUND_TREADS_PER_CELL, (b + 0.5) / GROUND_TREADS_PER_CELL];
      if (Math.hypot(middle[0] - x, middle[1] - y) < radius && heightAt(a, b) !== null) melting.push([a, b]);
    }
  }
  if (melting.length < 1) return [];
  const over = layTreads(chunks, melting, () => null);
  const heightsOf = new Map<string, Int16Array>();
  const perSample = GROUND_TREADS_PER_CELL / GROUND_SAMPLES_PER_CELL;
  for (const [a, b] of melting) {
    for (const i of [Math.floor(a / perSample), Math.floor(a / perSample) + 1]) {
      for (const j of [Math.floor(b / perSample), Math.floor(b / perSample) + 1]) {
        const beside = [-1, 0].flatMap((da) => [-1, 0].map((db) => heightAt(i * perSample + da, j * perSample + db)));
        const lain = beside.filter((height): height is number => height !== null);
        if (lain.length < 1) continue;
        const [cx, cy] = [Math.floor(i / GROUND_CHUNK_SAMPLES), Math.floor(j / GROUND_CHUNK_SAMPLES)];
        const key = keyOf(cx, cy);
        const heights =
          heightsOf.get(key) ?? held.get(key)?.heights.slice() ?? new Int16Array(GROUND_CHUNK_SAMPLE_COUNT);
        heights[(j - cy * GROUND_CHUNK_SAMPLES) * GROUND_CHUNK_SAMPLES + (i - cx * GROUND_CHUNK_SAMPLES)] = Math.max(
          ...lain
        );
        heightsOf.set(key, heights);
      }
    }
  }
  const melted = new Map(over.map((chunk) => [keyOf(chunk.cx, chunk.cy), chunk]));
  for (const [key, heights] of heightsOf) {
    const [cx, cy] = key.split(',').map(Number);
    const chunk = melted.get(key) ?? held.get(key) ?? { cx, cy, heights, paint: null, treads: null };
    melted.set(key, { ...chunk, heights });
  }
  return [...melted.values()];
}
