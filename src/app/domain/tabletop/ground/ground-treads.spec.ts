import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { applyGroundDab } from '@axe/domain/tabletop/ground/ground-brush';
import {
  GROUND_CHUNK_SAMPLE_COUNT,
  type GroundChunkData,
  readGroundChunk,
} from '@axe/domain/tabletop/ground/ground-chunk-data';
import { GroundChunk } from '@axe/domain/tabletop/ground/ground-field';
import { groundOverIce } from '@axe/domain/tabletop/ground/ground-over-ice';
import { groundSightSegments } from '@axe/domain/tabletop/ground/ground-sight';
import { groundLiftOfBlock, groundRangeOver, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import {
  decodeGroundTreads,
  encodeGroundTreads,
  type GroundTread,
  hasTreads,
  NO_TREAD,
  noTreads,
  sameTreads,
} from '@axe/domain/tabletop/ground/ground-treads';
import { layTreads, overlaid, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';

/** The treads of a box of cells. */
function* placesIn(x0: number, y0: number, x1: number, y1: number): Generator<TreadPlace> {
  for (let b = y0 * 4; b < y1 * 4; b++) for (let a = x0 * 4; a < x1 * 4; a++) yield [a, b];
}
const rock = (height: number): GroundTread => ({ height, face: 'rock', dressed: false });
/** A terrace of two cells high from 4,4 to 8,8. */
const terrace = () => layTreads([], placesIn(4, 4, 8, 8), () => rock(2));

describe('levelled ground', () => {
  it('comes back from text as it was, the look of each tread with it, in little room', () => {
    const [chunk] = layTreads([], placesIn(2, 3, 9, 7), (a) => ({
      ...{ height: a / 16, face: 'masonry', dressed: a > 20 },
      sloped: a > 24,
    }));
    const text = encodeGroundTreads(chunk.treads);
    expect(sameTreads(decodeGroundTreads(text), chunk.treads)).toBe(true);
    expect(encodeGroundTreads(terrace()[0].treads).length).toBeLessThan(400);
  });

  it('reads nothing levelled as nothing, and a broken text as nothing rather than as ground at nought', () => {
    expect(encodeGroundTreads(noTreads())).toBe('');
    expect(decodeGroundTreads('')).toBeNull();
    const text = encodeGroundTreads(terrace()[0].treads);
    expect(decodeGroundTreads(text.slice(0, 40))).toBeNull();
    expect(hasTreads(null)).toBe(false);
  });

  it('is kept and read back by a chunk of the table, and left out by a chunk written without any', () => {
    const [made] = terrace();
    const chunk = new GroundChunk();
    [chunk.cx, chunk.cy] = ['0', '0'];
    chunk.write(made.heights, made.paint, made.treads);
    expect(sameTreads(readGroundChunk(chunk)!.treads, made.treads)).toBe(true);
    chunk.write(made.heights, null);
    expect(chunk.treads).toBe('');
  });

  it('stands as high as its treads up to the very edge, and beyond it as the samples have it', () => {
    const ground = groundSurfaceOf(terrace());
    expect(ground.isFlat).toBe(false);
    expect([4, 5.5, 7.99].map((x) => ground.heightAt(x, 5))).toEqual([2, 2, 2]);
    expect([3.99, 8, 20].map((x) => ground.heightAt(x, 5))).toEqual([0, 0, 0]);
    expect(groundRangeOver(ground, { x: 3, y: 3 }, { x: 5, y: 5 })).toEqual({ lowest: 0, highest: 2 });
  });

  it('bears what stands on it at its own height, a little out over its edge and all, and what is mostly off it below', () => {
    const ground = groundSurfaceOf(terrace());
    const lift = (x: number, y: number, width = 1, depth = 1) =>
      groundLiftOfBlock(ground, 50, { location: { x: x * 50, y: y * 50 }, width, depth }) / 50;
    expect(lift(5, 5)).toBe(2);
    expect(lift(4, 4, 4, 4)).toBe(2);
    expect(lift(3.8, 5)).toBe(2);
    expect(lift(3.4, 5)).toBe(0);
    expect(lift(1, 1)).toBe(0);
  });

  it('goes on at the rim of the board as it is there, for a cell of hexes that stands half beyond it', () => {
    const ground = groundSurfaceOf(layTreads([], placesIn(0, 2, 2, 4), () => rock(1.5)));
    expect(ground.heightAt(-0.4, 3)).toBe(1.5);
    expect(ground.heightAt(-1.4, 3)).toBe(0);
    expect(groundLiftOfBlock(ground, 50, { location: { x: -25, y: 125 }, width: 1, depth: 1 }) / 50).toBe(1.5);
  });

  it('leaves the lift of what stands on ground that is not levelled as it was', () => {
    const heights = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT).map((_, at) => (at % 32) * 4 + Math.floor(at / 32));
    const hill: GroundChunkData = { cx: 0, cy: 0, heights, paint: null };
    const bare = groundSurfaceOf([hill]);
    const levelled = groundSurfaceOf(layTreads([hill], placesIn(12, 12, 14, 14), () => rock(1)));
    for (const [x, y, rotate] of [
      [1.3, 2.7, 0],
      [5, 5, 30],
      [9.2, 3.1, 90],
    ]) {
      const block = { location: { x: x * 50, y: y * 50 }, width: 2, depth: 1, rotate };
      expect(groundLiftOfBlock(levelled, 50, block)).toBe(groundLiftOfBlock(bare, 50, block));
    }
  });

  it('stops sight at its edge with one wall a side, and none within it', () => {
    const segments = groundSightSegments(groundSurfaceOf(terrace()), 600, 600, 50);
    expect(segments).toHaveLength(4);
    expect(segments.map(({ heightPx }) => heightPx)).toEqual([100, 100, 100, 100]);
    expect(segments.map(({ x1, x2 }) => [Math.round(x1), Math.round(x2)])).toContainEqual([200, 200]);
  });

  it('is levelled again as its samples have it where a place is given nothing, and holds the chunks round it', () => {
    const made = terrace();
    const cleared = layTreads(made, placesIn(4, 4, 8, 8), () => null);
    expect(cleared[0].treads).toBeNull();
    const wide = layTreads([], placesIn(14, 14, 18, 18), () => rock(1));
    expect(wide.map(({ cx, cy }) => [cx, cy])).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]);
  });

  it('leans in a slope from the ground at its foot to the terrace at its head, meeting both without a step', () => {
    const ramp = layTreads(terrace(), placesIn(0, 5, 4, 7), (a) => ({ ...rock((a + 0.5) / 8), sloped: true }));
    const ground = groundSurfaceOf(ramp);
    for (const x of [0, 0.3, 1.1, 2.6, 3.99]) expect(ground.heightAt(x, 6)).toBeCloseTo(x / 2, 1);
    expect(ground.treads!.cornersAt(0, 24)).toEqual([0, 0.125, 0.125, 0]);
    expect(ground.treads!.cornersAt(15, 24)![1]).toBe(2);
    // Two treads side by side stand at one height where they meet.
    for (let a = 0; a < 15; a++) {
      const [here, next] = [ground.treads!.cornersAt(a, 24)!, ground.treads!.cornersAt(a + 1, 24)!];
      expect([here[1], here[2]]).toEqual([next[0], next[3]]);
    }
    expect(ground.treads!.cornersAt(20, 24)).toBeNull();
    expect(ground.heightAt(2, 4.9)).toBe(0);
  });

  it('is worn down by the brush: a hill rises off its top, its edge becomes a slope, and it stands where the brush is not', () => {
    const made = terrace();
    const worn = overlaid(made, applyGroundDab(made, { kind: 'raise', x: 6, y: 6, radius: 1, strength: 0.5 }));
    const ground = groundSurfaceOf(worn);
    expect(ground.heightAt(6, 6)).toBeCloseTo(2.5, 2);
    expect(ground.heightAt(4.5, 4.5)).toBe(2);
    expect(worn[0].treads!.heights.some((height) => height === NO_TREAD)).toBe(true);

    const edge = groundSurfaceOf(
      overlaid(made, applyGroundDab(made, { kind: 'smooth', x: 4, y: 6, radius: 1, strength: 0.2 }))
    );
    expect(edge.heightAt(3.9, 6)).toBeGreaterThan(0.5);
    expect(edge.heightAt(6.5, 6)).toBe(2);
  });

  it('keeps its treads under a dab of paint', () => {
    const made = terrace();
    const painted = applyGroundDab(made, { kind: 'paint', layer: 'sand', x: 6, y: 6, radius: 2, strength: 1 });
    expect(sameTreads(painted[0].treads, made[0].treads)).toBe(true);
  });

  it('is stood on at the ice over a pit dug in it', () => {
    const pit = groundSurfaceOf(layTreads([], placesIn(4, 4, 8, 8), () => rock(-1)));
    const grid = cellGridOf(12, 12, 50, GridType.SQUARE);
    const at = 5 * 12 + 5;
    const ice = groundOverIce(pit, new Map([[at, { index: at, surfacePx: -10, ice: 1 } as never]]), grid);
    expect(ice.heightAt(5.5, 5.5)).toBeCloseTo(-0.2);
    expect(ice.heightAt(6.5, 5.5)).toBe(-1);
  });
});
