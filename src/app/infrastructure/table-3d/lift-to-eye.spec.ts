import { type FlatStand, liftToEye } from '@axe/infrastructure/table-3d/lift-to-eye';
import {
  type Camera,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu';

const LIFT = 0.75;

/** A board a little turned, seen from ahead and above, and from behind it. */
const TURNED = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4);
const STAND: FlatStand = {
  middle: new Vector3(120, 80, -40),
  front: new Vector3(0, 0, 1).applyQuaternion(TURNED),
  width: 300,
  height: 160,
};
const EYES = [new Vector3(500, 700, 900), new Vector3(-300, 400, -1100), new Vector3(900, 60, 200)];

function looking(camera: Camera, from: Vector3): Camera {
  camera.position.copy(from);
  camera.lookAt(100, 50, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

function eyeOf(camera: Camera) {
  return {
    at: camera instanceof PerspectiveCamera ? camera.position : null,
    looks: camera.getWorldDirection(new Vector3()),
  };
}

function board(): Mesh {
  const mesh = new Mesh(new PlaneGeometry(1, 1));
  mesh.quaternion.copy(TURNED);
  mesh.position.copy(STAND.middle);
  mesh.scale.set(STAND.width, STAND.height, 1);
  return mesh;
}

/** Where the corners of a mesh are drawn, across and up the screen, and how deep. */
function cornersOf(mesh: Mesh, camera: Camera): Vector3[] {
  mesh.updateMatrixWorld(true);
  const places = mesh.geometry.getAttribute('position');
  return Array.from({ length: places.count }, (_, at) =>
    new Vector3().fromBufferAttribute(places, at).applyMatrix4(mesh.matrixWorld).project(camera)
  );
}

const CAMERAS: [string, () => Camera][] = [
  ['an eye at a point', () => new PerspectiveCamera(50, 1.6, 100, 5000)],
  ['an eye that sees square on', () => new OrthographicCamera(-800, 800, 500, -500, 1, 5000)],
];

describe.each(CAMERAS)('something flat lifted to %s', (_name, camera) => {
  it.each(EYES)('is drawn where it stood, as deep as if lifted off its plane to the side of the eye at %o', (from) => {
    const seen = looking(camera(), from);
    const eye = eyeOf(seen);
    const [stood, lifted, offPlane] = [board(), board(), board()];
    const toEye = STAND.front.dot(eye.at ? eye.at.clone().sub(STAND.middle) : eye.looks.clone().negate());
    offPlane.position.addScaledVector(STAND.front, Math.sign(toEye) * LIFT);
    liftToEye(lifted, STAND, LIFT, eye);

    const [before, after] = [cornersOf(stood, seen), cornersOf(lifted, seen)];
    after.forEach((corner, at) => {
      expect(corner.x).toBeCloseTo(before[at].x, 9);
      expect(corner.y).toBeCloseTo(before[at].y, 9);
      expect(corner.z).toBeLessThan(before[at].z);
    });
    // The middle is where the two can be told against each other, for the one off its plane is drawn aside.
    const depth = (corners: Vector3[]) => corners.reduce((sum, { z }) => sum + z, 0) / corners.length;
    const nearer = (corners: Vector3[]) => depth(before) - depth(corners);
    expect(nearer(after) / nearer(cornersOf(offPlane, seen))).toBeGreaterThan(0.9);
  });
});

describe('something flat seen edge on', () => {
  it('is drawn somewhere, no nearer than halfway to the eye', () => {
    const lifted = board();
    const at = STAND.middle.clone().add(new Vector3(400, 0, 0).applyQuaternion(TURNED));
    liftToEye(lifted, STAND, LIFT, { at, looks: new Vector3(-1, 0, 0) });
    expect(lifted.position.distanceTo(at)).toBeCloseTo(200);

    liftToEye(lifted, STAND, LIFT, { at: null, looks: new Vector3(-1, 0, 0).applyQuaternion(TURNED) });
    expect(lifted.position.distanceTo(STAND.middle)).toBeLessThan(20);
  });
});
