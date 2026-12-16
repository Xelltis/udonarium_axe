import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';

/** How far past the board what lies under its floor is hidden, in table pixels: past the edge of any view. */
const SKIRT_PX = 20000;
/** How far under the floor it lies, so that nothing lying on the floor past the board's edge is cut by it. */
const UNDER_FLOOR_PX = 2;
/** Drawn after the sky and before all else, so that only what is drawn under the floor later is hidden. */
const SKIRT_ORDER = -50;

type Point = { readonly x: number; readonly y: number };

/** A board as what it covers of the floor: its box in table pixels and, on hexes, the corners of each of its cells. */
export interface SkirtedBoard {
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly hexes: readonly (readonly Point[])[] | null;
}

/**
 * The hexes there would be beside a board of hexes if it went on, each by its corners: they fill the
 * notches its edge leaves inside its box.
 */
function hexesBeside(hexes: readonly (readonly Point[])[]): Point[][] {
  const middleOf = (corners: readonly Point[]): Point => ({
    x: corners.reduce((sum, { x }) => sum + x, 0) / corners.length,
    y: corners.reduce((sum, { y }) => sum + y, 0) / corners.length,
  });
  const key = ({ x, y }: Point) => `${Math.round(x)},${Math.round(y)}`;
  const there = new Set(hexes.map((corners) => key(middleOf(corners))));
  const beside: Point[][] = [];
  for (const corners of hexes) {
    const middle = middleOf(corners);
    corners.forEach((from, side) => {
      const to = corners[(side + 1) % corners.length];
      const step = { x: from.x + to.x - middle.x * 2, y: from.y + to.y - middle.y * 2 };
      const name = key({ x: middle.x + step.x, y: middle.y + step.y });
      if (there.has(name)) return;
      there.add(name);
      beside.push(corners.map(({ x, y }) => ({ x: x + step.x, y: y + step.y })));
    });
  }
  return beside;
}

/**
 * Hides what has gone under the floor where the board does not: an unseen sheet round the board, which
 * draws nothing of its own but says how near it lies, so that a wall at the board's edge, sunk into the
 * floor to be drawn low, is not seen hanging under the board past its edge, nor in the notches along the
 * edge of a board of hexes.
 */
export class BoardSkirt {
  readonly mesh: Mesh;
  private laid: SkirtedBoard | null = null;

  constructor() {
    const material = new MeshBasicNodeMaterial({ colorWrite: false });
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.renderOrder = SKIRT_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.matrixAutoUpdate = false;
  }

  /** Lays it round a board where anything has sunk, or takes it away. */
  lay(board: SkirtedBoard | null, sunk: boolean): void {
    this.mesh.visible = sunk && board !== null;
    if (!sunk || !board || board === this.laid) return;
    this.laid = board;
    const { x, y, width, height } = board.box;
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
    for (const [first, ...rest] of board.hexes ? hexesBeside(board.hexes) : []) {
      for (let at = 0; at + 1 < rest.length; at++) {
        points.push([first.x, first.y], [rest[at + 1].x, rest[at + 1].y], [rest[at].x, rest[at].y]);
      }
    }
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
