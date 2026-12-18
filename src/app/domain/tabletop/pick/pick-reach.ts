import type { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import type { PickShape } from '@axe/domain/tabletop/pick/pick-geometry';
import type { PickTarget } from '@axe/domain/tabletop/pick/pick-index';

/** The stretch of the board a target stands over, in table pixels, and how high it stands. */
interface Reach {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly top: number;
}

/** Each target's reach, worked out once: a target is made anew as what it stands for changes. */
const reaches = new WeakMap<PickTarget, Reach | null>();

/** The targets given, sorted out by where they stand for lines of sight cast up from points among them. */
export interface TargetReach {
  /** The targets a line cast from its origin outward may meet, as it is cast from no nearer than that. */
  along(ray: TableRay): PickTarget[];
}

/**
 * Sorts targets out by where they stand, for lines cast up from points among them, as from a lamp to the
 * eye: such a line is soon over the top of everything, so most of a great many blocks are passed over
 * without the shape of each being looked at. A target of a shape with no reach of its own is never
 * passed over.
 */
export function reachOfTargets(targets: readonly PickTarget[]): TargetReach {
  const reached = targets.map((target) => ({ target, reach: reachOf(target) }));
  const top = reached.reduce((highest, { reach }) => Math.max(highest, reach?.top ?? -Infinity), -Infinity);
  return {
    along: ({ origin, direction }) => {
      const far = direction.z > 0 ? Math.max(0, (top - origin.z) / direction.z) : Infinity;
      const end = { x: ended(origin.x, direction.x, far), y: ended(origin.y, direction.y, far) };
      const [minX, maxX] = [Math.min(origin.x, end.x), Math.max(origin.x, end.x)];
      const [minY, maxY] = [Math.min(origin.y, end.y), Math.max(origin.y, end.y)];
      return reached
        .filter(
          ({ reach }) =>
            !reach || (reach.minX <= maxX && reach.maxX >= minX && reach.minY <= maxY && reach.maxY >= minY)
        )
        .map(({ target }) => target);
    },
  };
}

/** How far along one way of the board a line has come after a stretch, which for one running level has no end. */
function ended(from: number, way: number, far: number): number {
  return way === 0 ? from : from + way * far;
}

function reachOf(target: PickTarget): Reach | null {
  const known = reaches.get(target);
  if (known !== undefined) return known;
  let reach: Reach | null = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, top: -Infinity };
  for (const shape of target.shapes) {
    const added = reachOfShape(shape);
    reach = reach && added && joined(reach, added);
  }
  reaches.set(target, reach);
  return reach;
}

function reachOfShape(shape: PickShape): Reach | null {
  if (shape.kind !== 'prism') return null;
  const xs = shape.outline.map((corner) => corner.x);
  const ys = shape.outline.map((corner) => corner.y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
    top: Math.max(shape.base, shape.top),
  };
}

function joined(a: Reach, b: Reach): Reach {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
    top: Math.max(a.top, b.top),
  };
}
