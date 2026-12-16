import type { SurfaceFrame } from '@axe/domain/tabletop/surface-space';
import type { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { whiteBoardFrame } from '@axe/domain/tabletop/white-board-frame';

/** What is read of a stage to say what ground it marks out. */
export type StageGround = Pick<WhiteBoard, 'width' | 'height' | 'rotate' | 'posZ'> & {
  readonly location: { readonly x: number; readonly y: number };
};

/** The face of a stage as it lies on the floor: a stage is never stood up, whatever it says of its tilt. */
function frameOf(stage: StageGround, cellPx: number): SurfaceFrame {
  const { width, height, rotate, posZ, location } = stage;
  return whiteBoardFrame({ width, height, rotate, posZ, pitch: 0, location: { x: location.x, y: location.y } }, cellPx);
}

/** A point of the floor as a point of a stage, across and down it from its top left corner, in pixels. */
export function pointOnStage(
  stage: StageGround,
  point: { readonly x: number; readonly y: number },
  cellPx: number
): { x: number; y: number } {
  const { origin, u, v } = frameOf(stage, cellPx);
  const across = point.x - origin.x;
  const down = point.y - origin.y;
  return { x: across * u.x + down * u.y, y: across * v.x + down * v.y };
}

/** A point of a stage, across and down it from its top left corner, as a point of the floor. */
export function pointOffStage(
  stage: StageGround,
  point: { readonly x: number; readonly y: number },
  cellPx: number
): { x: number; y: number } {
  const { origin, u, v } = frameOf(stage, cellPx);
  return { x: origin.x + point.x * u.x + point.y * v.x, y: origin.y + point.x * u.y + point.y * v.y };
}

/**
 * Whether a stage marks out the ground a point of the floor is on. What stands on a stage stands on
 * the floor there, so that it moves, sees and is reached as anything on the map is; the stage only says
 * who is in the scene.
 */
export function isOnStage(
  stage: StageGround,
  point: { readonly x: number; readonly y: number },
  cellPx: number
): boolean {
  const at = pointOnStage(stage, point, cellPx);
  return at.x >= 0 && at.y >= 0 && at.x <= stage.width * cellPx && at.y <= stage.height * cellPx;
}
