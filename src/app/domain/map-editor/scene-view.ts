import { clamp } from '@axe/core/util/clamp';
import { floorPointUnder, slideBringing } from '@axe/domain/tabletop/camera/camera-grip';
import { cameraDepth, type TableCameraView, type TableLayout } from '@axe/domain/tabletop/camera/table-camera';
import { framingView } from '@axe/domain/tabletop/camera/table-framing';
import { TABLE_PERSPECTIVE_PX } from '@axe/domain/tabletop/physical-scale';

/** A point of the view a map is seen in, in pixels from its top left corner. */
export interface ViewPoint {
  readonly x: number;
  readonly y: number;
}

/** How the map stands as it is first seen in three dimensions: tipped back and turned a little aside. */
const FIRST_VIEW: TableCameraView = {
  positionX: 0,
  positionY: 0,
  positionZ: 0,
  rotateX: 48,
  rotateY: 0,
  rotateZ: 14,
  orthographic: false,
};
/** How near the eye comes and how far it goes, as the depth of the table's camera is told. */
const NEAREST = 2700;
const FURTHEST = -14000;
/** How far the map is tipped at most, in degrees: short of edge-on, where a press lands nowhere on it. */
const MOST_TIPPED = 82;
/** How far a drag of a pixel turns and tips the view, in degrees. */
const TURN_PER_PX = 0.35;
const TIP_PER_PX = 0.28;
const MARGIN_PX = 28;

/** A view of a map moved so that the point of its floor given shows at the point of the view given. */
function bringing(view: TableCameraView, layout: TableLayout, floor: ViewPoint, at: ViewPoint): TableCameraView {
  const slide = slideBringing(view, layout, floor, at.x, at.y);
  return { ...view, positionX: view.positionX + slide.x, positionY: view.positionY + slide.y };
}

/** A change of a view that keeps what is seen at a point of it there, as a hand that holds the map expects. */
function holding(
  view: TableCameraView,
  layout: TableLayout,
  at: ViewPoint,
  change: (view: TableCameraView) => TableCameraView
): TableCameraView {
  const floor = floorPointUnder(view, layout, at.x, at.y);
  const changed = change(view);
  return floor ? bringing(changed, layout, floor, at) : changed;
}

/** The view that shows a whole map, seen the way it is seen now, or as it is first seen. */
export function viewOfWhole(layout: TableLayout, now: TableCameraView = FIRST_VIEW): TableCameraView {
  const { boardWidth: x, boardHeight: y } = layout;
  const corners = [
    { x: 0, y: 0, z: 0 },
    { x, y: 0, z: 0 },
    { x: 0, y, z: 0 },
    { x, y, z: 0 },
  ];
  const inset = { left: MARGIN_PX, top: MARGIN_PX, right: MARGIN_PX, bottom: MARGIN_PX };
  return framingView(now, layout, corners, inset, { nearest: NEAREST, furthest: FURTHEST });
}

/** The view turned and tipped by a drag of so many pixels, about what is in its middle. */
export function viewTurned(view: TableCameraView, layout: TableLayout, dx: number, dy: number): TableCameraView {
  return holding(view, layout, { x: layout.width / 2, y: layout.height / 2 }, (now) => ({
    ...now,
    rotateZ: now.rotateZ - dx * TURN_PER_PX,
    rotateX: clamp(now.rotateX - dy * TIP_PER_PX, 0, MOST_TIPPED),
  }));
}

/** The view turned by so many degrees clockwise about what a point of it shows, as two fingers twist it. */
export function viewTwisted(view: TableCameraView, layout: TableLayout, at: ViewPoint, deg: number): TableCameraView {
  return holding(view, layout, at, (now) => ({ ...now, rotateZ: now.rotateZ + deg }));
}

/** The view slid so that the point of the floor a hand took hold of goes along with it. */
export function viewSlid(view: TableCameraView, layout: TableLayout, held: ViewPoint, to: ViewPoint): TableCameraView {
  return bringing(view, layout, held, to);
}

/** The view brought nearer to what a point of it shows, or drawn off from it, by as many times. */
export function viewZoomed(view: TableCameraView, layout: TableLayout, at: ViewPoint, by: number): TableCameraView {
  return holding(view, layout, at, (now) => ({
    ...now,
    positionZ: clamp(TABLE_PERSPECTIVE_PX - cameraDepth(now.positionZ) / by, FURTHEST, NEAREST),
  }));
}
