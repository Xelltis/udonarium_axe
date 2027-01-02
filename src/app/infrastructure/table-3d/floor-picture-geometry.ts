import { boardGroundOf } from '@axe/domain/tabletop/world/board-ground';
import type { TableWorldPoint } from '@axe/domain/tabletop/world/board-shape';
import type { TableWorldFloorPicture } from '@axe/domain/tabletop/world/floor-pictures';
import type { TableWorldBoard } from '@axe/domain/tabletop/world/table-world';
import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from 'three/webgpu';

/**
 * What a picture laid on the floor is drawn over: the triangles of the board it lies on, or of a shape
 * of its own, each corner wearing the place of the picture over it, across and up, which runs past
 * nought and one where the triangle runs past the picture.
 */
export interface FloorPictureShape {
  readonly geometry: BufferGeometry;
  /**
   * Whether the triangles are the board's own, corner for corner, which lie exactly where the board
   * does; otherwise a shape of its own, which lies in the board's plane only as nearly as the corners
   * of either are worked out.
   */
  readonly boardsOwn: boolean;
}

/** A box squared up to the table, in table pixels. */
interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/**
 * Where a picture lies on the board, as the triangles it is drawn over, or null where it lies off it.
 *
 * Over raised and sunk ground, and over a board of hexes, those of the board's own triangles that
 * reach into the box the picture is squared up in, which follow the ground and the board's edge as
 * the board does; over a flat square board, the picture's own outline cut to the board's box. Either
 * way nothing reaches past the board, and the picture shows within its outline alone.
 */
export function floorPictureShape(picture: TableWorldFloorPicture, board: TableWorldBoard): FloorPictureShape | null {
  const place = placeOnPicture(picture);
  const bounds = boundsOf(picture);
  const ground = boardGroundOf(board);
  if (ground) return ownTriangles(ground.points, ground.triangles, bounds, place);
  if (board.shape.hexes) return hexesOver(board.shape.hexes, bounds, place);
  return outlineOver(picture, board.shape.box, place);
}

/** Where a point of the board stands on a picture, across it from its west side and up it from its south side. */
type PlaceOnPicture = (x: number, y: number) => readonly [number, number];

function placeOnPicture(picture: TableWorldFloorPicture): PlaceOnPicture {
  const turn = (picture.rotateDeg * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const width = picture.widthPx || 1;
  const depth = picture.depthPx || 1;
  return (x, y) => {
    const dx = x - picture.x;
    const dy = y - picture.y;
    return [(dx * cos + dy * sin) / width + 0.5, 0.5 - (-dx * sin + dy * cos) / depth];
  };
}

/** The box a picture turned about its middle is squared up in. */
function boundsOf(picture: TableWorldFloorPicture): Bounds {
  const turn = (picture.rotateDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(turn));
  const sin = Math.abs(Math.sin(turn));
  const halfAcross = (picture.widthPx * cos + picture.depthPx * sin) / 2;
  const halfDown = (picture.widthPx * sin + picture.depthPx * cos) / 2;
  return {
    minX: picture.x - halfAcross,
    minY: picture.y - halfDown,
    maxX: picture.x + halfAcross,
    maxY: picture.y + halfDown,
  };
}

/** Whether a triangle's box meets a box. */
function meets(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, bounds: Bounds): boolean {
  return (
    Math.max(ax, bx, cx) >= bounds.minX &&
    Math.min(ax, bx, cx) <= bounds.maxX &&
    Math.max(ay, by, cy) >= bounds.minY &&
    Math.min(ay, by, cy) <= bounds.maxY
  );
}

/**
 * Those triangles of the board's mesh over the ground that reach into a box, each point at its height
 * as the board lays it.
 */
function ownTriangles(
  points: Float32Array,
  triangles: Uint32Array,
  bounds: Bounds,
  place: PlaceOnPicture
): FloorPictureShape | null {
  const kept = new Map<number, number>();
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const keep = (point: number): number => {
    let at = kept.get(point);
    if (at === undefined) {
      at = kept.size;
      kept.set(point, at);
      const [x, y, z] = [points[point * 3], points[point * 3 + 1], points[point * 3 + 2]];
      positions.push(x, z, y);
      uvs.push(...place(x, y));
    }
    return at;
  };
  for (let at = 0; at < triangles.length; at += 3) {
    const [a, b, c] = [triangles[at], triangles[at + 1], triangles[at + 2]];
    const [ax, ay, bx, by, cx, cy] = [
      points[a * 3],
      points[a * 3 + 1],
      points[b * 3],
      points[b * 3 + 1],
      points[c * 3],
      points[c * 3 + 1],
    ];
    if (!meets(ax, ay, bx, by, cx, cy, bounds)) continue;
    index.push(keep(a), keep(b), keep(c));
  }
  if (index.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  return { geometry, boardsOwn: true };
}

/** The cells of a board of hexes that reach into a box, each cut into triangles as the board is. */
function hexesOver(
  hexes: readonly (readonly TableWorldPoint[])[],
  bounds: Bounds,
  place: PlaceOnPicture
): FloorPictureShape | null {
  const positions: number[] = [];
  const uvs: number[] = [];
  const corner = (point: TableWorldPoint) => {
    positions.push(point.x, 0, point.y);
    uvs.push(...place(point.x, point.y));
  };
  for (const hex of hexes) {
    const xs = hex.map((point) => point.x);
    const ys = hex.map((point) => point.y);
    if (Math.max(...xs) < bounds.minX || Math.min(...xs) > bounds.maxX) continue;
    if (Math.max(...ys) < bounds.minY || Math.min(...ys) > bounds.maxY) continue;
    for (let i = 1; i < hex.length - 1; i++) {
      corner(hex[0]);
      corner(hex[i]);
      corner(hex[i + 1]);
    }
  }
  if (positions.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return { geometry, boardsOwn: true };
}

/** A picture's own outline, turned as it is, cut to a box and lying flat on it. */
function outlineOver(
  picture: TableWorldFloorPicture,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  place: PlaceOnPicture
): FloorPictureShape | null {
  const outline = cutToBox(cornersOf(picture), {
    minX: box.x,
    minY: box.y,
    maxX: box.x + box.width,
    maxY: box.y + box.height,
  });
  if (outline.length < 3) return null;
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 1; i < outline.length - 1; i++) {
    for (const point of [outline[0], outline[i], outline[i + 1]]) {
      positions.push(point.x, 0, point.y);
      uvs.push(...place(point.x, point.y));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return { geometry, boardsOwn: false };
}

/** The corners of a picture turned about its middle, going round it. */
function cornersOf(picture: TableWorldFloorPicture): TableWorldPoint[] {
  const turn = (picture.rotateDeg * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const halfWidth = picture.widthPx / 2;
  const halfDepth = picture.depthPx / 2;
  return [
    [-halfWidth, -halfDepth],
    [halfWidth, -halfDepth],
    [halfWidth, halfDepth],
    [-halfWidth, halfDepth],
  ].map(([x, y]) => ({ x: picture.x + x * cos - y * sin, y: picture.y + x * sin + y * cos }));
}

/** A shape that goes round without turning back cut to a box, one side of the box at a time. */
function cutToBox(outline: readonly TableWorldPoint[], box: Bounds): TableWorldPoint[] {
  const sides: ((point: TableWorldPoint) => number)[] = [
    (point) => point.x - box.minX,
    (point) => box.maxX - point.x,
    (point) => point.y - box.minY,
    (point) => box.maxY - point.y,
  ];
  let cut = [...outline];
  for (const inside of sides) {
    const kept: TableWorldPoint[] = [];
    for (let i = 0; i < cut.length; i++) {
      const from = cut[i];
      const to = cut[(i + 1) % cut.length];
      const [a, b] = [inside(from), inside(to)];
      if (a >= 0) kept.push(from);
      if (a >= 0 !== b >= 0) {
        const share = a / (a - b);
        kept.push({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
      }
    }
    cut = kept;
    if (cut.length === 0) break;
  }
  return cut;
}
