import { type CellLayer, createLayer, createScene, type FillStyle } from '@axe/domain/map-editor/scene';
import { FloorPainter } from '@axe/infrastructure/map-editor/floor-painter';
import type { RenderHelpers } from '@axe/infrastructure/map-editor/render-scene';

const RED: FillStyle = { type: 'solid', color: '#f00' };
const helpers: RenderHelpers = { texturePattern: () => null, stampImage: () => null };

describe('FloorPainter', () => {
  const rects: number[][] = [];

  beforeEach(() => {
    rects.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const acts: Record<string, unknown> = { canvas: this, rect: (...box: number[]) => rects.push(box) };
      return new Proxy(acts, { get: (_, key: string) => acts[key] ?? (() => {}) }) as never;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('draws all of a floor once, and from then on no more than was changed of it', () => {
    const scene = createScene(40, 30, 50);
    const layer = createLayer('cell', 'floor') as CellLayer;
    for (let col = 0; col < 40; col++) layer.cells[`${col},3`] = RED;
    scene.layers = [layer];
    const painter = new FloorPainter();
    const paint = (pictures = 0) => {
      rects.length = 0;
      return painter.painted(scene, () => helpers, 2048, pictures);
    };

    expect(paint()).toMatchObject({ width: 2000, height: 1500 });
    expect(rects).toEqual([[0, 150, 2000, 50]]);
    paint();
    expect(rects).toEqual([]);

    layer.cells['20,20'] = RED;
    paint();
    const [part, cell] = rects;
    expect(cell).toEqual([1000, 1000, 50, 50]);
    expect(part[2]).toBeLessThan(120);

    // Another picture may be the one that was missing.
    paint(1);
    expect(rects[0]).toEqual([0, 150, 2000, 50]);
  });
});
