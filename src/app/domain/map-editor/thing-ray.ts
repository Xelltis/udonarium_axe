import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import type { TableRay } from '@axe/domain/tabletop/camera/table-camera';

/** How much larger than itself a thing is taken for as it is looked for along a line of sight, in cells, so that a thin one is not missed. */
const SLACK = 0.06;
/** The least height a thing is taken for, in cells: a rug lies as flat as the floor under it. */
const LEAST_TALL = 0.05;

/** A box a thing fills, as wide and deep as it is about its middle, turned about it, in cells. */
export type ThingBody = Pick<SceneThing, 'x' | 'y' | 'width' | 'depth' | 'turn'>;

/**
 * How far along a line of sight a thing's box is first met, in table pixels, or null where the line
 * passes it by. The box stands as the thing does, turned about its middle, from its foot up as far as
 * it is tall, on ground `groundPx` over the board.
 */
function metAt(thing: SceneThing, body: ThingBody, ray: TableRay, cellPx: number, groundPx: number): number | null {
  const turn = (-body.turn * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const own = (x: number, y: number) => ({ x: x * cos - y * sin, y: x * sin + y * cos });
  const from = own(ray.origin.x - body.x * cellPx, ray.origin.y - body.y * cellPx);
  const way = own(ray.direction.x, ray.direction.y);
  const foot = thing.lift * cellPx + groundPx;
  const halfWide = (body.width / 2 + SLACK) * cellPx;
  const halfDeep = (body.depth / 2 + SLACK) * cellPx;
  const slabs = [
    { from: from.x, way: way.x, least: -halfWide, most: halfWide },
    { from: from.y, way: way.y, least: -halfDeep, most: halfDeep },
    {
      from: ray.origin.z,
      way: ray.direction.z,
      least: foot,
      most: foot + Math.max(LEAST_TALL, thing.look.height) * cellPx,
    },
  ];
  let near = ray.from ?? -Infinity;
  let far = Infinity;
  for (const slab of slabs) {
    if (Math.abs(slab.way) < 1e-9) {
      if (slab.from < slab.least || slab.from > slab.most) return null;
      continue;
    }
    const a = (slab.least - slab.from) / slab.way;
    const b = (slab.most - slab.from) / slab.way;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : null;
}

/** A thing met along a line of sight, and how far along it, in table pixels. */
export interface ThingMet {
  readonly thing: SceneThing;
  readonly along: number;
}

/**
 * The thing first met along a line of sight, which a press on it in three dimensions takes hold of, or null
 * for none. `groundPxOf` tells how high the ground lifts each, and nothing past `upTo` is met, as what stands
 * behind a hill is not. A thing among `bodies` fills the boxes given there rather than all of its own.
 */
export function thingAlong(
  things: readonly SceneThing[],
  ray: TableRay,
  cellPx: number,
  groundPxOf: (thing: SceneThing) => number = () => 0,
  upTo = Infinity,
  bodies: ReadonlyMap<string, readonly ThingBody[]> = new Map()
): ThingMet | null {
  let first: SceneThing | null = null;
  let least = upTo + SLACK * 2 * cellPx;
  for (const thing of things) {
    const groundPx = groundPxOf(thing);
    for (const body of bodies.get(thing.id) ?? [thing]) {
      const at = metAt(thing, body, ray, cellPx, groundPx);
      if (at === null || at >= least) continue;
      first = thing;
      least = at;
    }
  }
  return first && { thing: first, along: least };
}
