import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { clamp } from '@axe/core/util/clamp';
import { glideToCentre } from '@axe/domain/tabletop/camera/camera-glide';
import {
  type TableCameraView,
  type TableLayout,
  tablePointOfPage,
  tableSceneMatrix,
} from '@axe/domain/tabletop/camera/table-camera';

/** How far from straight above the isometric view looks down, in degrees. */
export const ISOMETRIC_TILT_DEG = 55;

/** How far round from north up the isometric view stands, in degrees, and how far apart the ways it faces are. */
const ISOMETRIC_TURN_DEG = 45;
export const QUARTER_TURN_DEG = 90;

/** The way the isometric view faces nearest to the way a view faces: corner on, on one of its four sides. */
export function isometricTurnOf(rotateZ: number): number {
  return ISOMETRIC_TURN_DEG + QUARTER_TURN_DEG * Math.round((rotateZ - ISOMETRIC_TURN_DEG) / QUARTER_TURN_DEG);
}

/**
 * The point of the board drawn at the middle of the box the camera looks through, held to the board: a
 * view that looks along the table far past the edge of it has the nearest point there is.
 */
export function boardPointInMiddle(view: TableCameraView, layout: TableLayout): { x: number; y: number } {
  const inverse = tableSceneMatrix(view, layout).invert(new Matrix3D());
  const at = tablePointOfPage(inverse, layout.left + layout.width / 2, layout.top + layout.height / 2);
  return { x: clamp(at.x, 0, layout.boardWidth), y: clamp(at.y, 0, layout.boardHeight) };
}

/** A view turned, tilted or drawn otherwise, slid so that what was at the middle of it still is. */
export function facingAboutMiddle(
  view: TableCameraView,
  layout: TableLayout,
  facing: Partial<Pick<TableCameraView, 'rotateX' | 'rotateY' | 'rotateZ' | 'orthographic'>>
): TableCameraView {
  const middle = boardPointInMiddle(view, layout);
  const faced = { ...view, ...facing };
  const slid = glideToCentre(faced, layout, middle);
  return { ...faced, positionX: faced.positionX + slid.x, positionY: faced.positionY + slid.y };
}
