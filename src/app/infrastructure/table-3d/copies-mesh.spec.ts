import { CopiesMesh } from '@axe/infrastructure/table-3d/copies-mesh';
import { BoxGeometry, Frustum, Matrix4, MeshBasicNodeMaterial, PerspectiveCamera } from 'three/webgpu';

describe('CopiesMesh', () => {
  const view = new Frustum();
  const spares = { areDrawn: false };
  let mesh: CopiesMesh;

  beforeEach(() => {
    const camera = new PerspectiveCamera(50, 1, 1, 100);
    view.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    spares.areDrawn = false;
    mesh = new CopiesMesh(new BoxGeometry(), new MeshBasicNodeMaterial(), 2, spares);
  });

  /** Has the mesh draw one copy of what it is, so far before the camera. */
  function standAt(z: number): void {
    mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, z));
    mesh.count = 1;
    mesh.computeBoundingSphere();
  }

  it('is passed over with no copy to draw, but where the card is readied for what it will draw', () => {
    mesh.count = 0;
    expect(mesh.intersectsFrustum(view)).toBe(false);
    spares.areDrawn = true;
    expect(mesh.intersectsFrustum(view)).toBe(true);
  });

  it('is drawn by where its copies are once it has any', () => {
    standAt(-10);
    expect(mesh.intersectsFrustum(view)).toBe(true);
    standAt(10);
    spares.areDrawn = true;
    expect(mesh.intersectsFrustum(view)).toBe(false);
  });
});
