import type { Vec3 } from '@axe/domain/dice/dice-3d/rotation';
import type { Tray } from '@axe/domain/dice/dice-3d/throw-validation';

/** How a frame's camera looks at its tray: its field of view in degrees, and how high above the floor it stands. */
export const FRAME_FOV = 18;
const FRAME_ELEVATION = (72 * Math.PI) / 180;
/** The line the camera stands back along from the middle of the tray. */
export const FRAME_DIRECTION: Vec3 = [0, -Math.cos(FRAME_ELEVATION), Math.sin(FRAME_ELEVATION)];
/** How high the tallest die stands as it rests, so one against the far wall keeps its top in the frame. */
const TALLEST_DIE = 2;
/** How many times the distance is halved between the nearest and the farthest it could be. */
const SEARCH_STEPS = 40;
const NEAREST = 1;
const FARTHEST = 400;
/** How many trays and aspects the distances found are kept for before they are forgotten. */
const KEPT_DISTANCES = 64;

const HALF_FOV_TAN = Math.tan((FRAME_FOV * Math.PI) / 360);

/** The distances found, by tray and aspect, so a throw drawn frame after frame searches once. */
const distances = new Map<string, number>();

/**
 * How far back a frame's camera stands from the middle of the tray, looking down at it, for the
 * whole floor and the dice resting against its walls to fit a frame of the aspect: the nearest
 * distance, to the precision of forty halvings, at which every corner of the tray's floor and of a
 * die's height above it projects into the frame.
 */
export function frameDistance(tray: Tray, aspect: number): number {
  const key = `${tray.halfWidth}|${tray.halfDepth}|${aspect}`;
  const kept = distances.get(key);
  if (kept !== undefined) return kept;

  const corners = [-1, 1].flatMap((sx) =>
    [-1, 1].flatMap((sy) => [0, TALLEST_DIE].map((z): Vec3 => [sx * tray.halfWidth, sy * tray.halfDepth, z]))
  );
  let near = NEAREST;
  let far = FARTHEST;
  for (let i = 0; i < SEARCH_STEPS; i++) {
    const distance = (near + far) / 2;
    const fits = corners.every((corner) => {
      const [x, y] = projected(corner, distance, aspect);
      return Math.abs(x) <= 1 && Math.abs(y) <= 1;
    });
    if (fits) far = distance;
    else near = distance;
  }

  if (distances.size >= KEPT_DISTANCES) distances.clear();
  distances.set(key, far);
  return far;
}

/** Where a point over a tray is seen in its frame: how far across it and down it, each as a share of the frame. */
export function seenInFrame(point: Vec3, tray: Tray, aspect: number): { readonly x: number; readonly y: number } {
  const [x, y] = projected(point, frameDistance(tray, aspect), aspect);
  return { x: (1 + x) / 2, y: (1 - y) / 2 };
}

/** Where a point lies in the frame of a camera so far back, from -1 at its left and foot to 1 at its right and top. */
function projected([x, y, z]: Vec3, distance: number, aspect: number): [number, number] {
  const [, back, up] = FRAME_DIRECTION;
  const depth = distance - (y * back + z * up);
  const high = y * up - z * back;
  return [x / (depth * HALF_FOV_TAN * aspect), high / (depth * HALF_FOV_TAN)];
}
