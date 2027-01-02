import { clamp } from '@axe/core/util/clamp';
import { floorPointUnder } from '@axe/domain/tabletop/camera/camera-grip';
import { boardMiddleOnBox, type TableCameraView, type TableLayout } from '@axe/domain/tabletop/camera/table-camera';
import { framingView } from '@axe/domain/tabletop/camera/table-framing';
import { TABLE_PERSPECTIVE_PX } from '@axe/domain/tabletop/physical-scale';

/*
 * A map in three dimensions is looked at as a hand-held camera would: it goes over the floor at one height, turns about
 * what is in its middle, and comes nearer to what is pointed at. All of these are told by a point of the floor, where it
 * is to show, and how far from the eye it is to be.
 */

/** A point of the view a map is seen in, in pixels from its top left corner, or one of its floor, in map pixels. */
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
/** How near the eye comes to what it looks at and how far it goes from it, in pixels. */
const NEAREST_PX = 300;
const FURTHEST_PX = 17000;
/** How far the map is tipped at most, in degrees: short of edge-on, where a press lands nowhere on it. */
const MOST_TIPPED = 82;
/** How far a drag of a pixel turns and tips the view, in degrees: as far as it does the table. */
export const TURNED_PER_PX = 0.25;
const MARGIN_PX = 28;
/**
 * How many times further than the middle of the view the floor may lie that a hand takes hold of: toward the horizon a
 * pixel is a great way.
 */
const FURTHEST_HELD = 4;

const RADIANS = Math.PI / 180;

/** A step over the floor as the eye sees it: to the right, down, and toward the eye. */
function seenStep({ rotateX, rotateZ }: TableCameraView, { x, y }: ViewPoint): readonly [number, number, number] {
  const [turn, tip] = [rotateZ * RADIANS, rotateX * RADIANS];
  const down = x * Math.sin(turn) + y * Math.cos(turn);
  return [x * Math.cos(turn) - y * Math.sin(turn), down * Math.cos(tip), down * Math.sin(tip)];
}

/** How far from the eye a point of the floor is, along the way it looks. */
function depthOf(view: TableCameraView, { boardWidth, boardHeight }: TableLayout, { x, y }: ViewPoint): number {
  const step = seenStep(view, { x: x - boardWidth / 2, y: y - boardHeight / 2 });
  return TABLE_PERSPECTIVE_PX - step[2] - view.positionZ;
}

/** The view, turned as it is, with a point of the floor showing at a point of it, so far from the eye. */
function placing(
  view: TableCameraView,
  layout: TableLayout,
  floor: ViewPoint,
  at: ViewPoint,
  depth: number
): TableCameraView {
  const [x, y, z] = seenStep(view, { x: floor.x - layout.boardWidth / 2, y: floor.y - layout.boardHeight / 2 });
  const middle = boardMiddleOnBox(layout);
  const scale = depth / TABLE_PERSPECTIVE_PX;
  return {
    ...view,
    positionX: (at.x - layout.width / 2) * scale - x - middle.x,
    positionY: (at.y - layout.height / 2) * scale - y - middle.y,
    positionZ: TABLE_PERSPECTIVE_PX - depth - z,
  };
}

function middleOf({ width, height }: TableLayout): ViewPoint {
  return { x: width / 2, y: height / 2 };
}

/**
 * The point of the floor at a point of the view, no further off than a hand may take hold of; null past that and over
 * the sky.
 */
export function floorHeldAt(view: TableCameraView, layout: TableLayout, at: ViewPoint): ViewPoint | null {
  const floor = floorPointUnder(view, layout, at.x, at.y);
  const middle = floor && floorPointUnder(view, layout, layout.width / 2, layout.height / 2);
  if (!floor || !middle) return null;
  return depthOf(view, layout, floor) > depthOf(view, layout, middle) * FURTHEST_HELD ? null : floor;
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
  const reach = { nearest: TABLE_PERSPECTIVE_PX - NEAREST_PX, furthest: TABLE_PERSPECTIVE_PX - FURTHEST_PX };
  return framingView({ ...now, positionX: 0, positionY: 0, positionZ: 0 }, layout, corners, inset, reach);
}

/** A change of how the view is turned that leaves what shows at a point of it there, as far off as it was. */
function about(
  view: TableCameraView,
  layout: TableLayout,
  at: ViewPoint,
  change: Partial<TableCameraView>
): TableCameraView {
  const floor = floorHeldAt(view, layout, at);
  const changed = { ...view, ...change };
  return floor ? placing(changed, layout, floor, at, depthOf(view, layout, floor)) : changed;
}

/** The view turned and tipped by a drag of so many pixels, about what is in its middle. */
export function viewTurned(view: TableCameraView, layout: TableLayout, dx: number, dy: number): TableCameraView {
  return about(view, layout, middleOf(layout), {
    rotateZ: view.rotateZ - dx * TURNED_PER_PX,
    rotateX: clamp(view.rotateX - dy * TURNED_PER_PX, 0, MOST_TIPPED),
  });
}

/** The view turned by so many degrees clockwise about what a point of it shows, as two fingers twist it. */
export function viewTwisted(
  view: TableCameraView,
  layout: TableLayout,
  deg: number,
  at: ViewPoint = middleOf(layout)
): TableCameraView {
  return about(view, layout, at, { rotateZ: view.rotateZ + deg });
}

/** The view gone over the floor by a step, in map pixels, at the height it is at, no further than the map goes. */
function gone(view: TableCameraView, layout: TableLayout, step: ViewPoint): TableCameraView {
  const middle = floorPointUnder(view, layout, layout.width / 2, layout.height / 2);
  if (!middle) return view;
  const within = (at: number, by: number, most: number) => clamp(at + by, Math.min(0, at), Math.max(most, at)) - at;
  const held = {
    x: within(middle.x, step.x, layout.boardWidth),
    y: within(middle.y, step.y, layout.boardHeight),
  };
  const [x, y, z] = seenStep(view, held);
  return {
    ...view,
    positionX: view.positionX - x,
    positionY: view.positionY - y,
    positionZ: view.positionZ - z,
  };
}

/** The view gone over the floor so that the point of it a hand took hold of goes along with the hand. */
export function viewSlid(view: TableCameraView, layout: TableLayout, held: ViewPoint, to: ViewPoint): TableCameraView {
  const under = floorHeldAt(view, layout, to);
  return under ? gone(view, layout, { x: held.x - under.x, y: held.y - under.y }) : view;
}

/**
 * The view gone over the floor to the right and ahead of it, by as much as so many pixels come to in the middle of the
 * view: as fast to the eye whether it is near or far, and along the floor however it is tipped.
 */
export function viewGone(view: TableCameraView, layout: TableLayout, right: number, ahead: number): TableCameraView {
  const middle = floorPointUnder(view, layout, layout.width / 2, layout.height / 2);
  if (!middle) return view;
  const scale = depthOf(view, layout, middle) / TABLE_PERSPECTIVE_PX;
  const turn = view.rotateZ * RADIANS;
  const [cos, sin] = [Math.cos(turn) * scale, Math.sin(turn) * scale];
  return gone(view, layout, { x: right * cos - ahead * sin, y: 0 - right * sin - ahead * cos });
}

/** The view brought nearer to what a point of it shows, or drawn off from it, by as many times. */
export function viewZoomed(view: TableCameraView, layout: TableLayout, at: ViewPoint, by: number): TableCameraView {
  const pointed = floorHeldAt(view, layout, at);
  const on = pointed ? at : middleOf(layout);
  const floor = pointed ?? floorHeldAt(view, layout, on);
  if (!floor) return view;
  return placing(view, layout, floor, on, clamp(depthOf(view, layout, floor) / by, NEAREST_PX, FURTHEST_PX));
}

/** The view gone over the floor until a point of it is in the middle. */
export function viewOver(view: TableCameraView, layout: TableLayout, floor: ViewPoint): TableCameraView {
  const middle = floorPointUnder(view, layout, layout.width / 2, layout.height / 2);
  return middle ? gone(view, layout, { x: floor.x - middle.x, y: floor.y - middle.y }) : view;
}
