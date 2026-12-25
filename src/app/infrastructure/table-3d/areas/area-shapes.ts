import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';

/**
 * A crystal standing on its foot, a cell of its own high and wide: upright sides drawn in a little
 * towards their top and a point over them. Its picture's place tells how light each side is and how high.
 */
export function spireShape(sides: number): BufferGeometry {
  const points: number[] = [];
  const places: number[] = [];
  const triangles: number[] = [];
  const corner = (side: number) => [Math.cos((side / sides) * Math.PI * 2), Math.sin((side / sides) * Math.PI * 2)];
  for (let side = 0; side < sides; side++) {
    const [ax, az] = corner(side);
    const [bx, bz] = corner(side + 1);
    const lit = 0.5 + 0.5 * Math.sin(((side + 0.5) / sides) * Math.PI * 2 + 0.9);
    const first = points.length / 3;
    points.push(ax, 0, az, bx, 0, bz, bx * 0.86, 0.68, bz * 0.86, ax * 0.86, 0.68, az * 0.86, 0, 1, 0);
    places.push(lit, 0, lit, 0, lit, 0.7, lit, 0.7, Math.min(1, lit + 0.2), 1);
    triangles.push(...[0, 1, 2, 0, 2, 3, 3, 2, 4].map((at) => first + at));
  }
  return shapeOf(points, places, triangles);
}

/** Which part of a mushroom a corner of its shape belongs to. */
export const MUSHROOM_PART = { stem: 0, cap: 1, gills: 2 } as const;

/**
 * A mushroom as the ways round and along each of its parts rather than as places: across tells how far
 * along the part a corner is, up how far round it, and deep which part it is, for the shader to bend
 * into a mushroom of its own.
 */
export function mushroomShape(rings: number, sides: number): BufferGeometry {
  const points: number[] = [];
  const triangles: number[] = [];
  for (const [part, steps] of [
    [MUSHROOM_PART.stem, 9],
    [MUSHROOM_PART.cap, rings],
    [MUSHROOM_PART.gills, 8],
  ]) {
    const first = points.length / 3;
    for (let step = 0; step <= steps; step++) {
      for (let side = 0; side <= sides; side++) points.push(step / steps, (side / sides) * Math.PI * 2, part);
    }
    for (let step = 0; step < steps; step++) {
      for (let side = 0; side < sides; side++) {
        const at = first + step * (sides + 1) + side;
        const next = at + sides + 1;
        triangles.push(at, next, at + 1, at + 1, next, next + 1);
      }
    }
  }
  return shapeOf(points, new Array((points.length / 3) * 2).fill(0), triangles);
}

/** A spike standing on its foot, as high as a cell of its own, its picture's place telling the turn round it and the height. */
export function spikeShape(sides: number): BufferGeometry {
  const points: number[] = [];
  const places: number[] = [];
  const triangles: number[] = [];
  for (let side = 0; side <= sides; side++) {
    const turn = (side / sides) * Math.PI * 2;
    points.push(Math.cos(turn), 0, Math.sin(turn), 0, 1, 0);
    places.push(side / sides, 0, side / sides, 1);
    if (side < sides) triangles.push(side * 2, side * 2 + 2, side * 2 + 1);
  }
  return shapeOf(points, places, triangles);
}

/** A pillar without ends about its own middle line, a cell wide to either side and as high, for a whirl of dust to be bent of. */
export function pillarShape(sides: number, rings: number): BufferGeometry {
  const points: number[] = [];
  const places: number[] = [];
  const triangles: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    for (let side = 0; side <= sides; side++) {
      const turn = (side / sides) * Math.PI * 2;
      points.push(Math.cos(turn), ring / rings, Math.sin(turn));
      places.push(side / sides, ring / rings);
      if (ring === rings || side === sides) continue;
      const at = ring * (sides + 1) + side;
      triangles.push(at, at + sides + 1, at + 1, at + 1, at + sides + 1, at + sides + 2);
    }
  }
  return shapeOf(points, places, triangles);
}

/** Half a ball standing on the ground, one across to either side, its picture's place telling the turn round it and the height. */
export function domeShape(sides: number, rings: number): BufferGeometry {
  const points: number[] = [];
  const places: number[] = [];
  const triangles: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const rise = (ring / rings) * (Math.PI / 2);
    for (let side = 0; side <= sides; side++) {
      const turn = (side / sides) * Math.PI * 2;
      points.push(Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise));
      places.push(side / sides, ring / rings);
      if (ring === rings || side === sides) continue;
      const at = ring * (sides + 1) + side;
      triangles.push(at, at + sides + 1, at + 1, at + 1, at + sides + 1, at + sides + 2);
    }
  }
  return shapeOf(points, places, triangles);
}

function shapeOf(points: number[], places: number[], triangles: number[]): BufferGeometry {
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(points, 3));
  shape.setAttribute('uv', new Float32BufferAttribute(places, 2));
  shape.setIndex(triangles);
  return shape;
}
