import type { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';

/** Where a line of sight meets the ground, in table pixels, and how far along the line that is. */
export interface GroundPoint {
  readonly x: number;
  readonly y: number;
  readonly along: number;
}

/** How finely a line of sight is followed over the ground, in cells: half as far apart as its samples stand. */
const STEP_CELLS = 0.25;
/** The most steps a line of sight is followed in, for one that all but grazes a vast board. */
const MOST_STEPS = 800;
/** How many times the step the line goes under the ground in is halved, to find where. */
const HALVINGS = 12;

/** How low and how high a ground stands at all, in cells, the bare board included. */
const reaches = new WeakMap<GroundSurface, { readonly low: number; readonly high: number }>();

function reachOf(ground: GroundSurface): { readonly low: number; readonly high: number } {
  const known = reaches.get(ground);
  if (known) return known;
  let low = 0;
  let high = 0;
  const { extent } = ground;
  if (extent) {
    for (let j = extent.j0; j <= extent.j1; j++) {
      for (let i = extent.i0; i <= extent.i1; i++) {
        const height = ground.sampleAt(i, j);
        low = Math.min(low, height);
        high = Math.max(high, height);
      }
    }
  }
  const { treads } = ground;
  if (treads) {
    for (let b = treads.extent.j0; b <= treads.extent.j1; b++) {
      for (let a = treads.extent.i0; a <= treads.extent.i1; a++) {
        const height = treads.heightAt(a, b) ?? 0;
        low = Math.min(low, height);
        high = Math.max(high, height);
      }
    }
  }
  const reach = { low, high };
  reaches.set(ground, reach);
  return reach;
}

/** Where a line of sight meets the level a height over the board, or null where it never comes down to it before the eye. */
export function levelPointAlong(ray: TableRay, heightPx: number): GroundPoint | null {
  const { origin, direction } = ray;
  if (Math.abs(direction.z) < 1e-9) return null;
  const along = (heightPx - origin.z) / direction.z;
  if (!Number.isFinite(along) || (ray.from !== undefined && along <= ray.from)) return null;
  return { x: origin.x + direction.x * along, y: origin.y + direction.y * along, along };
}

/**
 * The first point of the ground a line of sight comes to, over hills and into hollows, as the eye sees it:
 * the near side of a hill and not the board behind it. Null where the line meets no ground, as over the horizon.
 */
export function groundPointAlong(ray: TableRay, ground: GroundSurface, cellPx: number): GroundPoint | null {
  const { origin, direction } = ray;
  if (ground.isFlat || direction.z >= 0) return levelPointAlong(ray, 0);
  const { low, high } = reachOf(ground);
  const last = levelPointAlong(ray, low * cellPx);
  if (!last) return null;
  const pointAt = (along: number): GroundPoint => ({
    x: origin.x + direction.x * along,
    y: origin.y + direction.y * along,
    along,
  });
  const isUnder = ({ x, y, along }: GroundPoint) =>
    origin.z + direction.z * along <= ground.heightAt(x / cellPx, y / cellPx) * cellPx;
  let over = pointAt(Math.max((high * cellPx - origin.z) / direction.z, ray.from ?? -Infinity));
  if (isUnder(over)) return over;
  const across = Math.hypot(last.x - over.x, last.y - over.y) / (cellPx * STEP_CELLS);
  const steps = Math.min(MOST_STEPS, Math.max(1, Math.ceil(across)));
  const first = over.along;
  for (let step = 1; step <= steps; step++) {
    let under = pointAt(first + ((last.along - first) * step) / steps);
    if (!isUnder(under)) {
      over = under;
      continue;
    }
    for (let halving = 0; halving < HALVINGS; halving++) {
      const middle = pointAt((over.along + under.along) / 2);
      if (isUnder(middle)) under = middle;
      else over = middle;
    }
    return under;
  }
  return last;
}
