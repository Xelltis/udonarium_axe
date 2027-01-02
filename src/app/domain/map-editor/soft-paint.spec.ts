import {
  type CellLayer,
  createLayer,
  createScene,
  type FillStyle,
  type SoftStroke,
} from '@axe/domain/map-editor/scene';
import { eraseCell, hasPaintAt, hasPaintToClear, resizeScene, setCell } from '@axe/domain/map-editor/scene-ops';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import {
  MOST_SOFT_RADIUS,
  NATURAL_GROUNDS,
  SOFT_SAMPLES,
  type SoftMask,
  softMaskOf,
  thinnedPoints,
} from '@axe/domain/map-editor/soft-paint';
import { TEXTURE_IDS } from '@axe/domain/media/texture-catalog';
import { GridType } from '@axe/domain/tabletop/game-table';

const GRASS: FillStyle = { type: 'solid', color: '#3a7' };
const BOARDS: FillStyle = { type: 'solid', color: '#a73' };

function stroke(over: Partial<SoftStroke> = {}): SoftStroke {
  return { id: 's', fill: GRASS, radius: 1, rough: 0.5, points: [5, 5, 9, 5], ...over };
}

/** How much of a point of the map a mask covers, from 0 to 255. */
function coverAt({ left, top, width, height, cover }: SoftMask, x: number, y: number): number {
  const [i, j] = [Math.floor(x * SOFT_SAMPLES) - left, Math.floor(y * SOFT_SAMPLES) - top];
  return i < 0 || j < 0 || i >= width || j >= height ? 0 : cover[j * width + i];
}

describe('softMaskOf()', () => {
  it('covers all of the way the hand went, and nothing far from it', () => {
    for (const rough of [0, 0.5, 1]) {
      const mask = softMaskOf(stroke({ rough }), 20, 12)!;
      for (const x of [5, 6.3, 7.7, 9]) expect(coverAt(mask, x, 5)).toBe(255);
      for (const y of [2.9, 7.1]) expect(coverAt(mask, 7, y)).toBe(0);
    }
  });

  it('breaks its edge up the more the rougher it is, and the same way every time', () => {
    const reachesOf = (rough: number) => {
      const mask = softMaskOf(stroke({ rough }), 20, 12)!;
      return Array.from({ length: 60 }, (_, i) => {
        const x = 5.2 + i * 0.06;
        for (let y = 5; y > 3; y -= 1 / SOFT_SAMPLES) if (coverAt(mask, x, y) < 128) return 5 - y;
        return 2;
      });
    };
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
    expect(spread(reachesOf(0))).toBeLessThan(0.1);
    expect(spread(reachesOf(0.5))).toBeGreaterThan(spread(reachesOf(0)));
    expect(spread(reachesOf(1))).toBeGreaterThan(spread(reachesOf(0.5)));
    expect(reachesOf(0.7)).toEqual(reachesOf(0.7));
  });

  it('is a round dab for a press alone, cut off at the edge of the map, and nothing past it', () => {
    const dab = softMaskOf(stroke({ points: [0, 0], rough: 0 }), 20, 12)!;
    expect([dab.left, dab.top]).toEqual([0, 0]);
    expect(coverAt(dab, 0.2, 0.2)).toBe(255);
    expect(coverAt(dab, 0.95, 0.95)).toBe(0);
    expect(softMaskOf(stroke({ points: [-8, -8] }), 20, 12)).toBeNull();
    expect(softMaskOf(stroke({ points: [] }), 20, 12)).toBeNull();
  });
});

describe('thinnedPoints()', () => {
  it('keeps the first and the last point and drops those that tell nothing between them', () => {
    const still = [1, 1, 1.01, 1, 1.02, 1, 1.03, 1];
    expect(thinnedPoints(still, 1)).toEqual([1, 1, 1.03, 1]);
    expect(thinnedPoints([1, 1, 2, 1, 3, 1], 1)).toEqual([1, 1, 2, 1, 3, 1]);
    expect(thinnedPoints([4, 2], 1)).toEqual([4, 2]);
  });
});

describe('a layer painted by the cell and free of the cells', () => {
  const layerOf = (): CellLayer => createLayer('cell', 'floor') as CellLayer;

  it('remembers which cells were painted or cleared over which strokes, and only where there are any', () => {
    const layer = layerOf();
    setCell(layer, 1, 1, BOARDS);
    expect(layer.after).toBeUndefined();
    layer.strokes = [stroke()];
    setCell(layer, 5, 5, BOARDS);
    layer.strokes = [...layer.strokes, stroke({ id: 't' })];
    eraseCell(layer, 6, 5);
    expect(layer.after).toEqual({ '5,5': 1, '6,5': 2 });
    expect(Object.keys(layer.cells)).toEqual(['1,1', '5,5']);
  });

  it('is told to be painted at a point by a cell or a stroke there, unless it was cleared since', () => {
    const layer = layerOf();
    layer.strokes = [stroke()];
    expect(hasPaintAt(layer, 5.5, 5.5, 5, 5)).toBe(true);
    expect(hasPaintAt(layer, 5.5, 8.5, 5, 8)).toBe(false);
    eraseCell(layer, 5, 5);
    expect(hasPaintAt(layer, 5.5, 5.5, 5, 5)).toBe(false);
    setCell(layer, 5, 8, BOARDS);
    expect(hasPaintAt(layer, 5.5, 8.5, 5, 8)).toBe(true);
    layer.strokes = [stroke({ fill: null })];
    expect(hasPaintAt(layer, 8.5, 5.5, 8, 5)).toBe(false);
  });

  it('is told to be painted all along the way of a hand however fast it went, and nowhere it was wiped since', () => {
    const layer = layerOf();
    const painted = (col: number, row = 5) => hasPaintAt(layer, col + 0.5, row + 0.5, col, row);
    layer.strokes = [stroke({ points: [2.5, 5.5, 14.5, 5.5] })];
    expect([2, 6, 8, 11, 14, 17].map((col) => painted(col))).toEqual([true, true, true, true, true, false]);

    setCell(layer, 8, 5, BOARDS);
    layer.strokes = [...layer.strokes, stroke({ id: 'wipe', fill: null, points: [6.5, 5.5, 8.5, 5.5] })];
    expect([2, 6, 8, 14].map((col) => painted(col))).toEqual([true, false, false, true]);
    expect([6, 8, 17].map((col) => hasPaintToClear(layer, col + 0.5, 5.5, col, 5))).toEqual([true, true, false]);
    setCell(layer, 8, 5, BOARDS);
    expect(painted(8)).toBe(true);
  });

  it('is the same once saved and read again, and leaves out what cannot be read without losing its order', () => {
    const scene = createScene(20, 12, 50, GridType.SQUARE);
    const layer = layerOf();
    layer.strokes = [stroke(), stroke({ id: 'wipe', fill: null, points: [6, 5] })];
    setCell(layer, 5, 5, BOARDS);
    scene.layers = [layer];
    expect(deserializeScene(serializeScene(scene))!.layers[0]).toMatchObject({
      strokes: layer.strokes,
      after: { '5,5': 2 },
    });

    const broken = JSON.parse(serializeScene(scene)) as { layers: Record<string, unknown>[] };
    broken.layers[0]['strokes'] = [{ fill: 'red', points: [1, 1] }, { ...stroke({ radius: 99 }), points: ['a'] }, null];
    broken.layers[0]['after'] = { '5,5': 9, '6,6': 'x' };
    const read = deserializeScene(JSON.stringify(broken))!.layers[0] as CellLayer;
    expect(read.strokes?.map(({ points }) => points)).toEqual([[], [], []]);
    expect(read.strokes?.[1].radius).toBe(MOST_SOFT_RADIUS);
    expect(read.after).toEqual({ '5,5': 3 });
  });

  it('forgets the order of cells cut off as the map is made smaller', () => {
    const scene = createScene(20, 12, 50, GridType.SQUARE);
    const layer = layerOf();
    layer.strokes = [stroke()];
    setCell(layer, 2, 2, BOARDS);
    setCell(layer, 15, 2, BOARDS);
    scene.layers = [layer];
    resizeScene(scene, 10, 10);
    expect(layer.after).toEqual({ '2,2': 1 });
  });

  it('names its natural grounds by textures there are', () => {
    for (const id of NATURAL_GROUNDS) expect(TEXTURE_IDS as readonly string[]).toContain(id);
  });
});
