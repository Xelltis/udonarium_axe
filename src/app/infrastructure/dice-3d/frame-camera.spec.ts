import { seenInFrame } from '@axe/domain/dice/dice-3d/frame-view';
import { placeFrameCamera } from '@axe/infrastructure/dice-3d/frame-camera';
import { PerspectiveCamera, Vector3 } from 'three';

/** Whether every corner of the tray's floor and of a die's height above it projects into the camera's frame. */
function fits(camera: PerspectiveCamera, tray: { halfWidth: number; halfDepth: number }): boolean {
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const z of [0, 2]) {
        const p = new Vector3(sx * tray.halfWidth, sy * tray.halfDepth, z).project(camera);
        if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return false;
      }
    }
  }
  return true;
}

describe('the frame camera', () => {
  it('places the camera where it was always placed, and no nearer than the tray fits', () => {
    const camera = new PerspectiveCamera(30, 2, 0.5, 400);
    camera.up.set(0, 0, 1);
    const tray = { halfWidth: 4, halfDepth: 2 };

    placeFrameCamera(camera, tray, 2);

    expect(camera.position.toArray()).toEqual([
      0,
      expect.closeTo(-5.313751514713792, 9),
      expect.closeTo(16.354045557474702, 9),
    ]);
    expect(camera.near).toBeCloseTo(3.4391322234312613, 9);
    expect(camera.far).toBeCloseTo(51.586983351468916, 9);
    expect(fits(camera, tray)).toBe(true);

    camera.position.multiplyScalar(0.99);
    camera.updateMatrixWorld();
    expect(fits(camera, tray)).toBe(false);
  });

  it('sees a point where the frame is reckoned to see it', () => {
    const camera = new PerspectiveCamera(30, 2, 0.5, 400);
    camera.up.set(0, 0, 1);
    const tray = { halfWidth: 5, halfDepth: 2 };

    placeFrameCamera(camera, tray, 2.5);

    const { x, y } = new Vector3(2, -1, 1).project(camera);
    const seen = seenInFrame([2, -1, 1], tray, 2.5);
    expect([seen.x, seen.y]).toEqual([expect.closeTo((1 + x) / 2, 9), expect.closeTo((1 - y) / 2, 9)]);
  });
});
