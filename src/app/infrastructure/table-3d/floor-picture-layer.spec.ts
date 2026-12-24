import { GridType } from '@axe/domain/tabletop/grid-type';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { boardShapeOf } from '@axe/domain/tabletop/world/board-shape';
import type { TableWorldFloorPicture } from '@axe/domain/tabletop/world/floor-pictures';
import { type TableWorldBoard } from '@axe/domain/tabletop/world/table-world';
import { LAYERS_OVER_BOARD, PICTURES_OVER_BOARD } from '@axe/infrastructure/table-3d/floor-order';
import { FloorPictureLayer } from '@axe/infrastructure/table-3d/floor-picture-layer';
import { type Material, Mesh, Texture } from 'three/webgpu';

/** Where the board is drawn in the order of things, and the faces of the blocks after it. */
const BOARD_ORDER = -2;
const BLOCKS_ORDER = -1;

function boardOf(gridType: GridType): TableWorldBoard {
  return {
    widthPx: 500,
    depthPx: 500,
    gridSize: 50,
    gridType,
    shape: boardShapeOf(10, 10, 50, gridType),
    pictureUrl: '',
    veiled: true,
    seesUnder: false,
    ground: null,
    floorGround: null,
    floorSurface: FLAT_GROUND,
  };
}

const square = boardOf(GridType.SQUARE);

function pictureOf(id: string, options: Partial<TableWorldFloorPicture> = {}): TableWorldFloorPicture {
  return {
    id,
    pictureUrl: `${id}.png`,
    x: 200,
    y: 200,
    widthPx: 100,
    depthPx: 100,
    rotateDeg: 0,
    opacity: 1,
    ...options,
  };
}

function pullOf(material: Material): [number, number] {
  return material.polygonOffset ? [material.polygonOffsetFactor, material.polygonOffsetUnits] : [0, 0];
}

describe('the pictures laid on the floor of a table drawn on a canvas', () => {
  let reads: { url: string; longestPx: number; texture: Texture; came: (read: unknown) => void }[];
  let layer: FloorPictureLayer;

  beforeEach(() => {
    reads = [];
    layer = new FloorPictureLayer(
      (url, longestPx, came) => {
        const texture = new Texture();
        reads.push({ url, longestPx, texture, came });
        return texture;
      },
      () => undefined
    );
  });

  afterEach(() => layer.dispose());

  function arrive(): void {
    for (const read of reads) read.texture.image = { width: 64, height: 64 };
    for (const read of reads) read.came(read.texture.image);
  }

  function meshes(): Mesh[] {
    return layer.group.children as Mesh[];
  }

  it('lets go of the pixels a picture was read into once the card has been sent them, still drawing it', () => {
    layer.place([pictureOf('map')], square, 'board');
    const read = document.createElement('canvas');
    read.width = 4096;
    read.height = 2048;
    reads[0].texture.image = read;
    reads[0].came(read);
    expect([layer.shown, read.width]).toEqual([1, 4096]);

    reads[0].texture.onUpdate?.(reads[0].texture);

    expect([read.width, read.height]).toEqual([0, 0]);
    layer.place([pictureOf('map', { x: 250 })], square, 'board');
    expect(layer.shown).toBe(1);
  });

  it('leaves the frames of a moving picture worn by the time it is sent as they are', () => {
    layer.place([pictureOf('map')], square, 'board');
    const still = document.createElement('canvas');
    const frame = document.createElement('canvas');
    still.width = frame.width = 64;
    reads[0].texture.image = still;
    reads[0].came(still);

    reads[0].texture.image = frame;
    reads[0].texture.onUpdate?.(reads[0].texture);

    expect([still.width, frame.width]).toEqual([64, 64]);
  });

  it('leaves the frame of a moving picture it wears by the time its picture comes as it is', () => {
    layer.place([pictureOf('map')], square, 'board');
    const still = document.createElement('canvas');
    const frame = document.createElement('canvas');
    still.width = frame.width = 64;
    reads[0].texture.image = frame;
    reads[0].came(still);

    reads[0].texture.onUpdate?.(reads[0].texture);

    expect([layer.shown, still.width, frame.width]).toEqual([1, 64, 64]);
  });

  it('draws none until its picture has come, and then the picture over the part of the board it lies on', () => {
    layer.place([pictureOf('map')], square, 'board');
    expect(layer.shown).toBe(0);

    arrive();

    expect(layer.shown).toBe(1);
    expect(layer.takeChanged()).toBe(true);
  });

  it('draws them one over another in the order they lie in, all between the board and the blocks', () => {
    const many = Array.from({ length: 64 }, (_, index) => pictureOf(`p${index}`));
    layer.place(many, square, 'board');
    const orders = meshes().map((mesh) => mesh.renderOrder);

    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(new Set(orders).size).toBe(64);
    expect(Math.min(...orders)).toBeGreaterThan(BOARD_ORDER);
    expect(Math.max(...orders)).toBeLessThan(BLOCKS_ORDER);

    layer.place([many[1], many[0]], square, 'board');
    const [zero, one] = meshes();
    expect(meshes()).toHaveLength(2);
    expect(one.renderOrder).toBeLessThan(zero.renderOrder);
  });

  it('keeps a picture over a shape of its own ahead of a flat square board by the slant as well, and one over the board’s own cells as the board’s layers are', () => {
    layer.place([pictureOf('map')], square, 'square');
    const own = pullOf(meshes()[0].material as Material);
    layer.place([pictureOf('map')], boardOf(GridType.HEX_VERTICAL), 'hex');
    const hexes = pullOf(meshes()[0].material as Material);

    expect(own).toEqual([PICTURES_OVER_BOARD.polygonOffsetFactor, PICTURES_OVER_BOARD.polygonOffsetUnits]);
    expect(hexes).toEqual([LAYERS_OVER_BOARD.polygonOffsetFactor, LAYERS_OVER_BOARD.polygonOffsetUnits]);
  });

  it('takes the light and the shadows the board takes, throws none and leaves no depth of its own', () => {
    layer.place([pictureOf('map')], square, 'board');
    const [mesh] = meshes();
    const material = mesh.material as Material;

    expect([mesh.receiveShadow, mesh.castShadow]).toEqual([true, false]);
    expect([material.transparent, material.depthWrite]).toEqual([true, false]);
  });

  it('reads a picture worn by two once, and lets it go once neither wears it, as when the table is changed', () => {
    layer.place(
      [pictureOf('a', { pictureUrl: 'map.png' }), pictureOf('b', { pictureUrl: 'map.png' })],
      square,
      'board'
    );
    expect(reads).toHaveLength(1);
    const letGo = vi.spyOn(reads[0].texture, 'dispose');

    layer.place([pictureOf('b', { pictureUrl: 'map.png' })], square, 'board');
    expect(letGo).not.toHaveBeenCalled();

    layer.place([pictureOf('c', { pictureUrl: 'rug.png' })], square, 'board');
    expect(letGo).toHaveBeenCalledTimes(1);
    expect(meshes()).toHaveLength(1);
  });

  it('lets every picture go where there is no board', () => {
    layer.place([pictureOf('map')], square, 'board');
    const letGo = vi.spyOn(reads[0].texture, 'dispose');

    layer.place([pictureOf('map')], null, '');

    expect(letGo).toHaveBeenCalledTimes(1);
    expect(meshes()).toHaveLength(0);
  });

  it('reads its picture no longer than the quality the table is drawn at lets it, and again as that changes', () => {
    layer.place([pictureOf('map')], square, 'board');
    expect(reads.map((read) => read.longestPx)).toEqual([4096]);
    const letGo = vi.spyOn(reads[0].texture, 'dispose');

    layer.setLongest(2048);

    expect(letGo).toHaveBeenCalledTimes(1);
    expect(reads.map((read) => read.longestPx)).toEqual([4096, 2048]);
    expect(meshes()).toHaveLength(1);
  });

  it('lays a picture again only where it moved, turned or was resized, or the board changed', () => {
    layer.place([pictureOf('map')], square, 'board');
    const geometry = meshes()[0].geometry;

    layer.place([pictureOf('map', { opacity: 0.5 })], square, 'board');
    expect(meshes()[0].geometry).toBe(geometry);

    layer.place([pictureOf('map', { rotateDeg: 45 })], square, 'board');
    expect(meshes()[0].geometry).not.toBe(geometry);
  });
});
