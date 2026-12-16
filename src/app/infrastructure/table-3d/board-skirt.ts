import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';

/** How far past the board what lies under its floor is hidden, in table pixels: past the edge of any view. */
const SKIRT_PX = 20000;
/** How far under the floor it lies, so that nothing lying on the floor past the board's edge is cut by it. */
const UNDER_FLOOR_PX = 2;
/** Drawn after the sky and before all else, so that only what is drawn under the floor later is hidden. */
const SKIRT_ORDER = -50;

/**
 * Hides what has gone under the floor where the board does not: an unseen sheet round the board, which
 * draws nothing of its own but says how near it lies, so that a wall at the board's edge, sunk into the
 * floor to be drawn low, is not seen hanging under the board past its edge.
 */
export class BoardSkirt {
  readonly mesh: Mesh;
  private laid = '';

  constructor() {
    const material = new MeshBasicNodeMaterial({ colorWrite: false });
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.renderOrder = SKIRT_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.matrixAutoUpdate = false;
  }

  /** Lays it round a board's box, in table pixels, where anything has sunk, or takes it away. */
  lay(box: { x: number; y: number; width: number; height: number }, sunk: boolean): void {
    this.mesh.visible = sunk;
    const key = JSON.stringify(box);
    if (!sunk || key === this.laid) return;
    this.laid = key;
    const { x, y, width, height } = box;
    const [west, east, north, south] = [x, x + width, y, y + height];
    const far = SKIRT_PX;
    const sheets = [
      [west - far, north - far, east + far, north],
      [west - far, south, east + far, south + far],
      [west - far, north, west, south],
      [east, north, east + far, south],
    ];
    const points = sheets.flatMap(([x1, y1, x2, y2]) => [
      [x1, y1],
      [x1, y2],
      [x2, y2],
      [x1, y1],
      [x2, y2],
      [x2, y1],
    ]);
    this.mesh.geometry.dispose();
    this.mesh.geometry = new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(new Float32Array(points.flatMap(([px, py]) => [px, -UNDER_FLOOR_PX, py])), 3)
    );
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}
