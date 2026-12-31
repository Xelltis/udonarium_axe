import type { TableWorldBoardShape } from '@axe/domain/tabletop/world/board-shape';
import type { FloorMesh } from '@axe/domain/tabletop/world/ground-cells';
import type { GroundMesh } from '@axe/domain/tabletop/world/ground-mesh';
import type { TableWorldBoard, TableWorldCap, TableWorldWall } from '@axe/domain/tabletop/world/table-world';
import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  PlaneGeometry,
  ShapeUtils,
  Vector2,
} from 'three/webgpu';

/**
 * The board's face, lying on the floor: its whole box on a square board, and each of its cells on a
 * hex board, with the picture's box read off across it.
 */
export function boardGeometry(board: TableWorldBoard): BufferGeometry {
  return gridOverBoard(board.shape.hexes, board.shape.box, 0);
}

/**
 * The board laid over raised and sunk ground: each point of the mesh at its height over the board,
 * the board's picture stretched over it as over the flat board.
 */
export function groundGeometry(ground: GroundMesh): BufferGeometry {
  const geometry = overGround(ground, 0, ground.uvs);
  if (ground.paint) geometry.setAttribute('paint', new Float32BufferAttribute(ground.paint, 4));
  return geometry;
}

/**
 * The board's own part of ground some of which is levelled: the tops that wear its picture, and how light each point
 * of them is, as `shade`. Ground levelled nowhere is the board's all over. It faces up, for the light that falls on it from
 * above to be on the side it is seen from, as on a flat board.
 */
export function boardOverGround(ground: GroundMesh): BufferGeometry {
  const geometry = groundGeometry(ground);
  geometry.setIndex(new BufferAttribute(facingUp(ground.stepped?.bare ?? ground.triangles), 1));
  if (!ground.stepped) return geometry;
  geometry.setAttribute('shade', new Float32BufferAttribute(ground.stepped.shade, 1));
  const { normals } = ground.stepped;
  const looks = new Float32Array(normals.length);
  for (let at = 0; at < normals.length; at += 3) {
    looks[at] = normals[at];
    looks[at + 1] = normals[at + 2];
    looks[at + 2] = normals[at + 1];
  }
  geometry.setAttribute('normal', new Float32BufferAttribute(looks, 3));
  return geometry;
}

/** Triangles laid out on the board from above as they are to be wound for their upper side to be the front of them. */
function facingUp(triangles: Uint32Array): Uint32Array {
  const turned = new Uint32Array(triangles.length);
  for (let at = 0; at < triangles.length; at += 3) {
    turned[at] = triangles[at];
    turned[at + 1] = triangles[at + 2];
    turned[at + 2] = triangles[at + 1];
  }
  return turned;
}

/**
 * The same mesh lifted a little off the ground, with a picture laid over the box given rather than
 * the board's: as the grid, drawn over the ground it follows.
 */
export function gridOverGround(
  ground: GroundMesh,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  liftPx: number
): BufferGeometry {
  return overGround(ground, liftPx, box);
}

/**
 * A part of the floor's mesh lifted off the ground by as much, wearing a picture laid over a box: a
 * sheet lying over the ground, as a range does, over the ground's mesh cut to its box.
 */
export function boxOverGround(
  mesh: FloorMesh,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  liftPx: number
): BufferGeometry {
  return overGround(mesh, liftPx, box);
}

/**
 * A mesh of the floor lifted off the ground by as much, wearing a picture laid over a box, or read
 * off at the places given, one to a point.
 */
function overGround(
  mesh: FloorMesh,
  liftPx: number,
  picture: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | Float32Array
): BufferGeometry {
  const { points } = mesh;
  const count = points.length / 3;
  const positions = new Float32Array(count * 3);
  const box = picture instanceof Float32Array ? null : picture;
  const uvs = picture instanceof Float32Array ? picture : new Float32Array(count * 2);
  // Told number by number, as a hand that shapes the ground has all of it laid anew at every step.
  for (let i = 0; i < count; i++) {
    const x = points[i * 3];
    const y = points[i * 3 + 1];
    positions[i * 3] = x;
    positions[i * 3 + 1] = points[i * 3 + 2] + liftPx;
    positions[i * 3 + 2] = y;
    if (!box) continue;
    uvs[i * 2] = (x - box.x) / box.width;
    uvs[i * 2 + 1] = 1 - (y - box.y) / box.height;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(new BufferAttribute(mesh.triangles, 1));
  return geometry;
}

/**
 * An upright face between two points of the floor, from its foot to its top, or to the heights a
 * slope over it folds through. A tiled picture runs along it a tile at a time, measured from its
 * first point and its foot; any other is stretched over the whole face, up to its highest point.
 *
 * Its triangles are wound so that its front is the side its first point is seen on the left of, which
 * is the outside of a block, whose sides run left to right as they are seen from outside.
 */
export function wallGeometry(wall: TableWorldWall): BufferGeometry {
  const length = Math.hypot(wall.bx - wall.ax, wall.by - wall.ay);
  const stops = wall.profile?.length
    ? wall.profile
    : [
        { at: 0, heightPx: wall.topPx },
        { at: 1, heightPx: wall.topPx },
      ];
  const highest = Math.max(...stops.map((stop) => stop.heightPx));
  const across = (at: number) => {
    if (wall.uFrom !== undefined && wall.uTo !== undefined) return wall.uFrom + (wall.uTo - wall.uFrom) * at;
    return wall.tilePx > 0 ? (length * at) / wall.tilePx : at;
  };
  const tileUpPx = wall.tileUpPx ?? wall.tilePx;
  const up = (height: number) =>
    wall.tilePx > 0
      ? (wall.vFrom ?? 0) + (height - wall.basePx) / tileUpPx
      : (height - wall.basePx) / (highest - wall.basePx || 1);
  const positions: number[] = [];
  const uvs: number[] = [];
  const turned = wall.profile?.length ? undefined : wall.uvs;
  const corner = (at: number, height: number) => {
    positions.push(wall.ax + (wall.bx - wall.ax) * at, height, wall.ay + (wall.by - wall.ay) * at);
    if (!turned) {
      uvs.push(across(at), up(height));
      return;
    }
    const placed = turned[at === 0 ? (height === wall.basePx ? 0 : 3) : height === wall.basePx ? 1 : 2];
    uvs.push(placed.x, placed.y);
  };
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stops[i];
    const to = stops[i + 1];
    corner(from.at, wall.basePx);
    corner(to.at, wall.basePx);
    corner(to.at, to.heightPx);
    corner(from.at, wall.basePx);
    corner(to.at, to.heightPx);
    corner(from.at, from.heightPx);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * A flat face of a block, its outline cut into triangles at its height. A tiled picture is laid
 * from the board's corner a tile at a time; any other is stretched over the outline's box.
 *
 * Its triangles are wound so that its front looks down, whichever way its outline runs round.
 */
export function capGeometry(cap: TableWorldCap): BufferGeometry {
  const contour = cap.outline.map((point) => new Vector2(point.x, point.y));
  const triangles = ShapeUtils.triangulateShape(contour, []);
  const xs = cap.outline.map((point) => point.x);
  const ys = cap.outline.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX || 1;
  const depth = Math.max(...ys) - minY || 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const triangle of triangles) {
    for (const index of triangle) {
      const point = cap.outline[index];
      positions.push(point.x, cap.heights?.[index] ?? cap.zPx, point.y);
      if (cap.uvs) uvs.push(cap.uvs[index].x, cap.uvs[index].y);
      else if (cap.tilePx > 0) uvs.push(point.x / cap.tilePx, -point.y / cap.tilePx);
      else uvs.push((point.x - minX) / width, 1 - (point.y - minY) / depth);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}

/** The faces met once, and the shapes of those met again: a face that stays while others about it change is built but twice. */
const facesMet = new WeakSet<object>();
const shapesKept = new WeakMap<object, BufferGeometry>();

/** The shape of a face, kept for one that is met again as the very same, to be read and not laid in a scene itself. */
export function shapeOf<Face extends object>(face: Face, build: (face: Face) => BufferGeometry): BufferGeometry {
  const kept = shapesKept.get(face);
  if (kept) return kept;
  const shape = build(face);
  if (facesMet.has(face)) shapesKept.set(face, shape);
  else facesMet.add(face);
  return shape;
}

/** Faces built apart, as one shape: their corners and the places of their pictures, one after another. */
export function mergedFaces(shapes: readonly BufferGeometry[]): BufferGeometry {
  const joined = (name: 'position' | 'uv') => {
    const parts = shapes.map((shape) => shape.getAttribute(name).array as Float32Array);
    const all = new Float32Array(parts.reduce((length, part) => length + part.length, 0));
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  };
  const merged = new BufferGeometry();
  merged.setAttribute('position', new Float32BufferAttribute(joined('position'), 3));
  merged.setAttribute('uv', new Float32BufferAttribute(joined('uv'), 2));
  return merged;
}

/**
 * The tops that wear the table's grid, lifted a hair above themselves, with the grid's canvas read
 * off at each point of the board, so the grid on a block lines up with the grid on the board.
 */
export function griddedTops(
  caps: readonly TableWorldCap[],
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  liftPx: number
): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const cap of caps) {
    const contour = cap.outline.map((point) => new Vector2(point.x, point.y));
    for (const triangle of ShapeUtils.triangulateShape(contour, [])) {
      for (const index of triangle) {
        const point = cap.outline[index];
        positions.push(point.x, (cap.heights?.[index] ?? cap.zPx) + liftPx, point.y);
        uvs.push((point.x - box.x) / box.width, 1 - (point.y - box.y) / box.height);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * The table's grid laid over the board a hair above it: over its box on a square board, and cut to
 * the board's cells on a hex board as the page cuts it, with the grid's canvas read off across its
 * own box.
 */
export function gridOverBoard(
  hexes: TableWorldBoardShape['hexes'],
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  liftPx: number
): BufferGeometry {
  if (!hexes) {
    const plane = new PlaneGeometry(box.width, box.height);
    plane.rotateX(-Math.PI / 2);
    plane.translate(box.x + box.width / 2, liftPx, box.y + box.height / 2);
    return plane;
  }
  const positions: number[] = [];
  const uvs: number[] = [];
  const corner = (point: { x: number; y: number }) => {
    positions.push(point.x, liftPx, point.y);
    uvs.push((point.x - box.x) / box.width, 1 - (point.y - box.y) / box.height);
  };
  for (const hex of hexes) {
    for (let i = 1; i < hex.length - 1; i++) {
      corner(hex[0]);
      corner(hex[i]);
      corner(hex[i + 1]);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}
