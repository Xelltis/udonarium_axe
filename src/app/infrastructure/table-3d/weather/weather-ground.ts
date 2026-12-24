import type { TableWorldCap } from '@axe/domain/tabletop/world/table-world';
import { capGeometry } from '@axe/infrastructure/table-3d/face-geometry';
import { BufferAttribute, BufferGeometry } from 'three/webgpu';

/** A box of the board, in table pixels. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What the weather lies on: the board, the tops of the blocks on it and the water between them, as the scene draws them. */
export interface WeatherGroundSource {
  /** The board's own face, made anew each time it is asked for. */
  readonly board: () => BufferGeometry;
  /** What tells one shape of the board from another. */
  readonly boardKey: string;
  readonly caps: readonly TableWorldCap[];
  /** The corners of the triangles of the surfaces of the water, x to the east, y to the south and z up. */
  readonly water: Float32Array;
  readonly box: Box;
  readonly gridSize: number;
}

/** How high the ground stands over the board, four numbers to a sample: its height, whether that is water, and two unused. */
export interface WeatherHeights {
  readonly heights: Float32Array;
  readonly across: number;
  readonly down: number;
  readonly stepPx: number;
}

/** How many samples of the ground there are along a cell, and the most there are along the board. */
const SAMPLES_PER_CELL = 4;
const MOST_SAMPLES = 512;

/** The tops of blocks weather lies on: those facing up that are there to be seen, and not made of glass. */
function liesOn(cap: TableWorldCap): boolean {
  return cap.facing === 'up' && !cap.glass && !cap.colour && !cap.faint;
}

/** The board and the tops of the blocks as one shape, for what lies on the ground and the fog that follows it. */
export function weatherGroundGeometry(source: WeatherGroundSource): BufferGeometry {
  const shapes = [source.board(), ...source.caps.filter(liesOn).map((cap) => capGeometry(cap))];
  const corners = shapes.map((shape) => shape.getAttribute('position').array as Float32Array);
  const points = new Float32Array(corners.reduce((sum, part) => sum + part.length, 0));
  const triangles: Uint32Array[] = [];
  let at = 0;
  shapes.forEach((shape, nth) => {
    const first = at / 3;
    points.set(corners[nth], at);
    const count = shape.index ? shape.index.count : corners[nth].length / 3;
    const index = shape.index;
    triangles.push(Uint32Array.from({ length: count }, (_, corner) => first + (index ? index.getX(corner) : corner)));
    at += corners[nth].length;
    shape.dispose();
  });
  const joined = new Uint32Array(triangles.reduce((sum, part) => sum + part.length, 0));
  let from = 0;
  for (const part of triangles) {
    joined.set(part, from);
    from += part.length;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(points, 3));
  geometry.setIndex(new BufferAttribute(joined, 1));
  return geometry;
}

/**
 * How high the ground stands at each sample of the board: the highest of the shapes over it, and the
 * surface of the water where that stands higher still, which what falls lands on.
 */
export function weatherHeightsOf(ground: BufferGeometry, source: WeatherGroundSource): WeatherHeights {
  const { box, gridSize } = source;
  const longest = Math.max(box.width, box.height, 1);
  const stepPx = Math.max(gridSize / SAMPLES_PER_CELL, longest / MOST_SAMPLES);
  const across = Math.max(1, Math.ceil(box.width / stepPx));
  const down = Math.max(1, Math.ceil(box.height / stepPx));
  const heights = new Float32Array(across * down * 4);
  const tops = new Float32Array(across * down).fill(-Infinity);
  const raise = (at: number, height: number) => (tops[at] = Math.max(tops[at], height));
  const grid = { box, stepPx, across, down };
  const points = ground.getAttribute('position').array;
  const index = ground.index!.array;
  overSamples(
    index.length / 3,
    (corner) => [points[index[corner] * 3], points[index[corner] * 3 + 2], points[index[corner] * 3 + 1]],
    grid,
    raise
  );
  tops.forEach((top, at) => (heights[at * 4] = Number.isFinite(top) ? top : 0));
  const { water } = source;
  overSamples(
    water.length / 9,
    (corner) => [water[corner * 3], water[corner * 3 + 1], water[corner * 3 + 2]],
    grid,
    (at, height) => {
      if (height < heights[at * 4]) return;
      heights[at * 4] = height;
      heights[at * 4 + 1] = 1;
    }
  );
  return { heights, across, down, stepPx };
}

type Corner = readonly [x: number, y: number, z: number];

/** Tells the height of each triangle over each sample whose middle it covers. */
function overSamples(
  triangles: number,
  cornerAt: (corner: number) => Corner,
  { box, stepPx, across, down }: { box: Box; stepPx: number; across: number; down: number },
  tell: (sample: number, height: number) => void
): void {
  for (let triangle = 0; triangle < triangles; triangle++) {
    const [a, b, c] = [cornerAt(triangle * 3), cornerAt(triangle * 3 + 1), cornerAt(triangle * 3 + 2)];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-6) continue;
    const sampleOf = (at: number, from: number) => (at - from) / stepPx - 0.5;
    const left = Math.max(0, Math.ceil(sampleOf(Math.min(a[0], b[0], c[0]), box.x)));
    const right = Math.min(across - 1, Math.floor(sampleOf(Math.max(a[0], b[0], c[0]), box.x)));
    const top = Math.max(0, Math.ceil(sampleOf(Math.min(a[1], b[1], c[1]), box.y)));
    const foot = Math.min(down - 1, Math.floor(sampleOf(Math.max(a[1], b[1], c[1]), box.y)));
    for (let row = top; row <= foot; row++) {
      const y = box.y + (row + 0.5) * stepPx;
      for (let column = left; column <= right; column++) {
        const x = box.x + (column + 0.5) * stepPx;
        const ofB = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
        const ofC = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
        if (ofB < -1e-6 || ofC < -1e-6 || ofB + ofC > 1 + 1e-6) continue;
        tell(row * across + column, a[2] + (b[2] - a[2]) * ofB + (c[2] - a[2]) * ofC);
      }
    }
  }
}
