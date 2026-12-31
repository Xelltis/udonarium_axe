import { GROUND_PAINT_FULL, GROUND_SAMPLES_PER_CELL } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL } from '@axe/domain/tabletop/ground/ground-treads';
import { steppedGroundMesh, type SteppedMesh } from '@axe/domain/tabletop/world/stepped-ground-mesh';

/**
 * The board drawn over raised or sunk ground: its points on the board in table pixels (across, down
 * and up, three to a point), where the board's picture lies at each (across and up it, two to a
 * point), and the triangles between them, three points to a triangle.
 */
export interface GroundMesh {
  readonly points: Float32Array;
  readonly uvs: Float32Array;
  readonly triangles: Uint32Array;
  /**
   * How much of each kind of ground covers the board's picture at each point, four to a point in the
   * order of `GROUND_PAINT_LAYERS`, each out of one and no more than one together. Null where nothing
   * is painted.
   */
  readonly paint: Float32Array | null;
  /** Where some of the ground is levelled, what of it wears the board's picture, how light it is, and its faces. */
  readonly stepped?: Pick<SteppedMesh, 'bare' | 'shade' | 'normals' | 'faces'>;
}

/**
 * The paint at every point of a mesh, read off the sample nearest each, or null where nothing is
 * painted anywhere. A sample whose shares come to more than full is read as full, in the same
 * proportions.
 */
function paintOf(points: Float32Array, ground: GroundSurface, gridSize: number): Float32Array | null {
  const count = points.length / 3;
  const paint = new Float32Array(count * 4);
  let painted = false;
  for (let point = 0; point < count; point++) {
    const shares = ground.paintAt(
      Math.round((points[point * 3] / gridSize) * GROUND_SAMPLES_PER_CELL),
      Math.round((points[point * 3 + 1] / gridSize) * GROUND_SAMPLES_PER_CELL)
    );
    if (!shares) continue;
    const total = shares.reduce((sum, share) => sum + share, 0);
    if (total <= 0) continue;
    painted = true;
    const out = Math.max(total, GROUND_PAINT_FULL);
    paint.set(
      Array.from(shares, (share) => share / out),
      point * 4
    );
  }
  return painted ? paint : null;
}

/** A box of the board, in table pixels. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The corners of a hex cell, in table pixels. */
export type Hex = readonly { readonly x: number; readonly y: number }[];

/** How many smaller triangles a side of a hex's triangle is split into, to follow the ground over it. */
const HEX_SPLITS = 4;

/** The places a box is sampled at along one side: a sample every half cell from the board's edge, and its far edge. */
function samplesAlong(from: number, length: number, step: number): number[] {
  const at: number[] = [];
  for (let offset = Math.ceil(from / step) * step; offset < from + length; offset += step) at.push(offset);
  if (at[0] !== from) at.unshift(from);
  at.push(from + length);
  return at;
}

/**
 * The square board's box over the ground, a point on every sample of the ground in it and along its
 * edges, each square of four split from its top left to its bottom right as the ground is read, so a
 * piece stands on the ground the reader sees.
 */
export function squareGroundMesh(box: Box, ground: GroundSurface, gridSize: number): GroundMesh {
  const mesh = bareSquareGroundMesh(box, ground, gridSize);
  return { ...mesh, paint: paintOf(mesh.points, ground, gridSize) };
}

/** Whether any of the ground under a box of the board may be levelled. */
function isLevelledIn({ x, y, width, height }: Box, ground: GroundSurface, gridSize: number): boolean {
  const { treads } = ground;
  if (!treads) return false;
  const { i0, j0, i1, j1 } = treads.extent;
  const step = gridSize / GROUND_TREADS_PER_CELL;
  return x < (i1 + 1) * step && x + width > i0 * step && y < (j1 + 1) * step && y + height > j0 * step;
}

/** Levelled ground as the board's mesh. */
function steppedMeshOf(hexes: readonly Hex[] | null, box: Box, ground: GroundSurface, gridSize: number): GroundMesh {
  const { points, uvs, triangles, ...stepped } = steppedGroundMesh(hexes, box, ground, gridSize);
  return { points, uvs, triangles, paint: null, stepped };
}

/** How high the ground stands at a point of the board, in table pixels: none past all that is kept of it, without looking. */
function heightPxOf(ground: GroundSurface, gridSize: number): (x: number, y: number) => number {
  const { extent } = ground;
  if (!extent) return () => 0;
  const step = gridSize / GROUND_SAMPLES_PER_CELL;
  const [left, top] = [(extent.i0 - 1) * step, (extent.j0 - 1) * step];
  const [right, bottom] = [(extent.i1 + 1) * step, (extent.j1 + 1) * step];
  return (x, y) =>
    x < left || y < top || x > right || y > bottom ? 0 : ground.heightAt(x / gridSize, y / gridSize) * gridSize;
}

/** The mesh of {@link squareGroundMesh}, unpainted. */
export function bareSquareGroundMesh(box: Box, ground: GroundSurface, gridSize: number): GroundMesh {
  if (isLevelledIn(box, ground, gridSize)) return steppedMeshOf(null, box, ground, gridSize);
  const step = gridSize / GROUND_SAMPLES_PER_CELL;
  const across = samplesAlong(box.x, box.width, step);
  const down = samplesAlong(box.y, box.height, step);
  const points = new Float32Array(across.length * down.length * 3);
  const uvs = new Float32Array(across.length * down.length * 2);
  const heightPxAt = heightPxOf(ground, gridSize);
  let at = 0;
  for (const y of down) {
    const up = 1 - (y - box.y) / box.height;
    for (const x of across) {
      points[at * 3] = x;
      points[at * 3 + 1] = y;
      points[at * 3 + 2] = heightPxAt(x, y);
      uvs[at * 2] = (x - box.x) / box.width;
      uvs[at * 2 + 1] = up;
      at++;
    }
  }
  const triangles = new Uint32Array((across.length - 1) * (down.length - 1) * 6);
  let written = 0;
  for (let j = 0; j < down.length - 1; j++) {
    for (let i = 0; i < across.length - 1; i++) {
      const topLeft = j * across.length + i;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + across.length;
      const bottomRight = bottomLeft + 1;
      triangles[written++] = topLeft;
      triangles[written++] = topRight;
      triangles[written++] = bottomRight;
      triangles[written++] = topLeft;
      triangles[written++] = bottomRight;
      triangles[written++] = bottomLeft;
    }
  }
  return { points, uvs, triangles, paint: null };
}

/**
 * A hex board's cells over the ground: each cell's outline kept, its triangles split smaller and each
 * point raised to the ground under it.
 */
export function hexGroundMesh(hexes: readonly Hex[], box: Box, ground: GroundSurface, gridSize: number): GroundMesh {
  const mesh = bareHexGroundMesh(hexes, box, ground, gridSize);
  return { ...mesh, paint: paintOf(mesh.points, ground, gridSize) };
}

/** The box round the cells given. */
function boxRound(hexes: readonly Hex[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const hex of hexes) {
    for (const { x, y } of hex) {
      [left, top] = [Math.min(left, x), Math.min(top, y)];
      [right, bottom] = [Math.max(right, x), Math.max(bottom, y)];
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The mesh of {@link hexGroundMesh}, unpainted. */
export function bareHexGroundMesh(
  hexes: readonly Hex[],
  box: Box,
  ground: GroundSurface,
  gridSize: number
): GroundMesh {
  if (isLevelledIn(boxRound(hexes), ground, gridSize)) return steppedMeshOf(hexes, box, ground, gridSize);
  const { places, uvs, triangles } = hexesLaidOut(hexes, box);
  const heightPxAt = heightPxOf(ground, gridSize);
  const points = new Float32Array((places.length / 2) * 3);
  for (let at = 0; at * 2 < places.length; at++) {
    const [x, y] = [places[at * 2], places[at * 2 + 1]];
    points[at * 3] = x;
    points[at * 3 + 1] = y;
    points[at * 3 + 2] = heightPxAt(x, y);
  }
  return { points, uvs, triangles, paint: null };
}

/** The mesh of hexes but for how high its points stand: where they lie, where in the board's picture, and the triangles between them. */
interface HexLaidOut {
  readonly places: Float32Array;
  readonly uvs: Float32Array;
  readonly triangles: Uint32Array;
}

/** How the hexes of a board were laid out last, which stays as it is however the ground under them is shaped. */
const laidOutBefore = new WeakMap<readonly Hex[], { readonly box: Box; readonly laid: HexLaidOut }>();

function hexesLaidOut(hexes: readonly Hex[], box: Box): HexLaidOut {
  const before = laidOutBefore.get(hexes);
  if (before?.box === box) return before.laid;
  const places: number[] = [];
  const uvs: number[] = [];
  const triangles: number[] = [];
  const point = (x: number, y: number): number => {
    places.push(x, y);
    uvs.push((x - box.x) / box.width, 1 - (y - box.y) / box.height);
    return places.length / 2 - 1;
  };
  for (const hex of hexes) {
    for (let k = 1; k < hex.length - 1; k++) {
      const [a, b, c] = [hex[0], hex[k], hex[k + 1]];
      const row: number[][] = [];
      for (let u = 0; u <= HEX_SPLITS; u++) {
        row.push([]);
        for (let v = 0; v <= HEX_SPLITS - u; v++) {
          const w = HEX_SPLITS - u - v;
          row[u].push(point((a.x * w + b.x * u + c.x * v) / HEX_SPLITS, (a.y * w + b.y * u + c.y * v) / HEX_SPLITS));
        }
      }
      for (let u = 0; u < HEX_SPLITS; u++) {
        for (let v = 0; v < HEX_SPLITS - u; v++) {
          triangles.push(row[u][v], row[u + 1][v], row[u][v + 1]);
          if (v < HEX_SPLITS - u - 1) triangles.push(row[u + 1][v], row[u + 1][v + 1], row[u][v + 1]);
        }
      }
    }
  }
  const laid = {
    places: new Float32Array(places),
    uvs: new Float32Array(uvs),
    triangles: new Uint32Array(triangles),
  };
  laidOutBefore.set(hexes, { box, laid });
  return laid;
}
