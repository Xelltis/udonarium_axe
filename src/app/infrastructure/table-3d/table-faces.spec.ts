import type { TableWorldCap, TableWorldWall } from '@axe/domain/tabletop/world/table-world';
import { SOLID_OPACITY } from '@axe/infrastructure/table-3d/half-clear';
import { SHADOW_CASTERS_LAYER, STANDING_ORDER } from '@axe/infrastructure/table-3d/sprite-layer';
import { TableFaces } from '@axe/infrastructure/table-3d/table-faces';
import type { SceneVeil } from '@axe/infrastructure/table-3d/veil';
import { type Material, type Mesh, Scene, Texture, Vector3 } from 'three/webgpu';

const GRID = 50;
const PANE = { half: true };
const SOLID = { half: false };

/** The side of a block facing south, a cell wide, from its foot up two cells. */
function side(block: string, col: number, row: number, more: Partial<TableWorldWall> = {}): TableWorldWall {
  const [ax, ay] = [col * GRID, row * GRID];
  return {
    id: `${block}:south`,
    ax,
    ay,
    bx: ax + GRID,
    by: ay,
    basePx: 0,
    topPx: GRID * 2,
    pictureUrl: 'pane.png',
    tilePx: 0,
    glass: false,
    ...more,
  };
}

function top(block: string, col: number, row: number, more: Partial<TableWorldCap> = {}): TableWorldCap {
  const [x, y] = [col * GRID, row * GRID];
  return {
    id: `${block}:top`,
    outline: [
      { x, y },
      { x: x + GRID, y },
      { x: x + GRID, y: y + GRID },
      { x, y: y + GRID },
    ],
    zPx: GRID * 2,
    facing: 'up',
    pictureUrl: 'pane.png',
    tilePx: 0,
    glass: false,
    ...more,
  };
}

describe('TableFaces', () => {
  let faces: TableFaces;

  beforeEach(() => {
    let read = SOLID;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: (picture: typeof SOLID) => (read = picture),
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4).fill(read.half ? 128 : 255),
      }),
    } as never);
    faces = new TableFaces(new Scene(), { cover: () => undefined } as unknown as SceneVeil, {
      sharedPicture: () => new Texture(),
      shadowsMoved: () => undefined,
    });
  });

  afterEach(() => {
    faces.dispose();
    vi.restoreAllMocks();
  });

  function meshes(): Mesh[] {
    const found: Mesh[] = [];
    faces.root.traverse((object) => {
      if ((object as Mesh).isMesh) found.push(object as Mesh);
    });
    return found;
  }

  const seen = () => meshes().filter((mesh) => mesh.layers.isEnabled(0));
  const hides = (mesh: Mesh) => (mesh.material as Material).depthWrite;

  it('draws the faces of a picture that is not half clear as one shape that hides what is behind it', () => {
    faces.set([side('a', 1, 1), side('b', 3, 1)], [], GRID);
    faces.pictureCame('pane.png', SOLID);

    expect(meshes()).toHaveLength(1);
    expect([hides(meshes()[0]), meshes()[0].castShadow]).toEqual([true, true]);
  });

  it('lets what stands behind a half clear face show through it, drawn among what stands and hiding nothing but by what is solid of it', () => {
    faces.set([side('a', 1, 1), side('b', 3, 1)], [], GRID);
    faces.pictureCame('pane.png', PANE);

    const [solid, ...clear] = seen();
    expect([hides(solid), (solid.material as Material).alphaTest]).toEqual([true, SOLID_OPACITY]);
    expect(clear.map((mesh) => [hides(mesh), mesh.renderOrder])).toEqual([
      [false, STANDING_ORDER],
      [false, STANDING_ORDER],
    ]);
    expect(clear.map((mesh) => mesh.position.toArray())).toEqual([
      [1.5 * GRID, GRID, GRID],
      [3.5 * GRID, GRID, GRID],
    ]);
  });

  it('draws a face drawn by itself where it stood', () => {
    faces.set([side('a', 1, 1)], [], GRID);
    const before = seen()[0].geometry.getAttribute('position').array;
    const were = Array.from(before);
    faces.pictureCame('pane.png', PANE);

    const clear = seen()[1];
    const places = clear.geometry.getAttribute('position');
    const now = Array.from({ length: places.count }, (_, at) =>
      new Vector3().fromBufferAttribute(places, at).add(clear.position).toArray()
    );
    expect(now.flat()).toEqual(were);
  });

  it('throws the shadow a half clear face always threw, from the whole of it, with nothing seen throwing one', () => {
    faces.set([side('a', 1, 1)], [], GRID);
    faces.pictureCame('pane.png', PANE);

    const thrown = meshes().filter((mesh) => mesh.castShadow);
    expect(thrown).toHaveLength(1);
    expect([thrown[0].layers.isEnabled(0), thrown[0].layers.isEnabled(SHADOW_CASTERS_LAYER)]).toEqual([false, true]);
    expect(faces.throwsShadowWith((thrown[0].material as Material & { map: Texture }).map)).toBe(true);
  });

  it('knows a half clear picture that came before the faces wearing it, until nothing wears it any more', () => {
    faces.pictureCame('pane.png', PANE);
    faces.set([side('a', 1, 1)], [], GRID);
    expect(seen()).toHaveLength(2);

    faces.forgetLooks(new Set());
    faces.set([side('b', 1, 1)], [], GRID);
    expect(seen()).toHaveLength(1);
  });

  it('leaves glass, a face drawn faint and a top wearing the table’s grid as they were', () => {
    faces.set(
      [side('a', 1, 1, { glass: true }), side('b', 3, 1, { faint: true })],
      [top('c', 5, 5, { gridded: true })],
      GRID
    );
    const before = meshes().length;
    faces.pictureCame('pane.png', PANE);
    expect(meshes()).toHaveLength(before);
  });

  it('lays the grid of a wall over the wall and under what lies on the faces', () => {
    faces.set([side('table', 1, 1, { gridUrl: 'grid.png' })], [], GRID);
    faces.pictureCame('pane.png', PANE);

    const order = seen().map((mesh) => mesh.renderOrder);
    expect(Math.max(...order)).toBe(STANDING_ORDER + 1);
  });

  it('draws the half clear faces of a chunk full of them as one shape rather than each by itself', () => {
    const maze = Array.from({ length: 100 }, (_, at) => side(`wall-${at}`, at % 10, Math.floor(at / 10)));
    faces.set(maze, [], GRID);
    faces.pictureCame('pane.png', PANE);
    expect(meshes()).toHaveLength(3);
  });
});
