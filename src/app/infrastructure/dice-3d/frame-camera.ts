import { FRAME_DIRECTION, FRAME_FOV, frameDistance } from '@axe/domain/dice/dice-3d/frame-view';
import type { Tray } from '@axe/domain/dice/dice-3d/throw-validation';
import type { PerspectiveCamera } from 'three';

/**
 * Sets the frame's camera high above the tray and a little in front of it, looking down at it, as
 * far back as {@link frameDistance} finds it needs to be. The tray is the frame's own shape,
 * so its walls stand about at the frame's edges.
 */
export function placeFrameCamera(camera: PerspectiveCamera, tray: Tray, aspect: number): void {
  const distance = frameDistance(tray, aspect);
  const [x, y, z] = FRAME_DIRECTION;
  camera.aspect = aspect;
  camera.fov = FRAME_FOV;
  camera.position.set(x, y, z).multiplyScalar(distance);
  camera.lookAt(0, 0, 0);
  camera.near = Math.max(0.5, distance * 0.2);
  camera.far = distance * 3;
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
}
