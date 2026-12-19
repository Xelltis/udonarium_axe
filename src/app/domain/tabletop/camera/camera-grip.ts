import {
  cameraDepth,
  pageOfTablePoint,
  perspectiveOf,
  type TableCameraView,
  type TableLayout,
  tableRayOfPage,
  tableSceneMatrix,
} from '@axe/domain/tabletop/camera/table-camera';

/** A point of the board's floor, in table pixels. */
export interface FloorPoint {
  readonly x: number;
  readonly y: number;
}

/** How long a slide the page moves a point by is measured over; any length gives the same answer. */
const MEASURED_SLIDE = 100;

/**
 * How many times smaller than the board's middle a point of the floor may be drawn and still be
 * held under the pointer. Further off, toward the horizon of a tilted view, a pixel of the pointer
 * would slide the view across a great stretch of the board at once.
 */
const FURTHEST_GRIP = 4;

/**
 * The point of the board's floor drawn at a point of the page, seen through `view`; null where the
 * page shows no floor there, as above the horizon of a tilted view.
 */
export function floorPointUnder(
  view: TableCameraView,
  layout: TableLayout,
  pageX: number,
  pageY: number
): FloorPoint | null {
  const ray = tableRayOfPage(tableSceneMatrix(view, layout).invert(), pageX, pageY, !view.orthographic);
  if (Math.abs(ray.direction.z) < 1e-9) return null;
  const along = -ray.origin.z / ray.direction.z;
  if (!Number.isFinite(along) || (ray.from !== undefined && along <= ray.from)) return null;
  return { x: ray.origin.x + ray.direction.x * along, y: ray.origin.y + ray.direction.y * along };
}

/**
 * How far to slide `view` across the screen, in the units of its position, for the point of the
 * floor given to be drawn at the point of the page given, so that a point taken hold of stays under
 * the pointer however near the camera stands and however the floor is tilted. A slide across the
 * screen keeps every point at its depth, so the page moves a point by the same share of any slide.
 *
 * A point drawn further off than {@link FURTHEST_GRIP} times smaller than the board's middle is moved
 * as though it stood that near.
 */
export function slideBringing(
  view: TableCameraView,
  layout: TableLayout,
  point: FloorPoint,
  pageX: number,
  pageY: number
): { x: number; y: number } {
  const now = pageOfTablePoint(tableSceneMatrix(view, layout), point.x, point.y, 0);
  const slid = { ...view, positionX: view.positionX + MEASURED_SLIDE };
  const moved = pageOfTablePoint(tableSceneMatrix(slid, layout), point.x, point.y, 0);
  const share = (moved.x - now.x) / MEASURED_SLIDE;
  const nearest = view.orthographic ? share : perspectiveOf(view) / cameraDepth(view.positionZ) / FURTHEST_GRIP;
  const held = Math.max(share, nearest);
  return { x: (pageX - now.x) / held, y: (pageY - now.y) / held };
}
