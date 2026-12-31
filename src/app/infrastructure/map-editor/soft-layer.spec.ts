import type { SoftStroke } from '@axe/domain/map-editor/scene';
import { drawSoftLayer } from '@axe/infrastructure/map-editor/soft-layer';

describe('drawSoftLayer()', () => {
  afterEach(() => vi.restoreAllMocks());

  /** What was drawn, in one list for all of these, as the canvases a layer is put together on are kept from one to the next. */
  const told: string[] = [];

  /** Has every canvas made write down, by turns, what is drawn on it and how it is laid over what was there. */
  function watch(): void {
    told.length = 0;
    let made = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const name = `c${made++}`;
      const kept: Record<string, unknown> = { canvas: this, globalCompositeOperation: 'source-over' };
      const acts: Record<string, (...args: never[]) => unknown> = {
        createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
        drawImage: () => told.push(`${name} image ${kept['globalCompositeOperation']}`),
        fillRect: () => told.push(`${name} fill ${kept['globalCompositeOperation']} ${String(kept['fillStyle'])}`),
        restore: () => (kept['globalCompositeOperation'] = 'source-over'),
      };
      return new Proxy(kept, { get: (_, key: string) => kept[key] ?? acts[key] ?? (() => {}) }) as never;
    });
  }

  const stroke = (id: string, color: string | null, points = [2, 2]): SoftStroke => ({
    ...{ id, radius: 0.5, rough: 0, points },
    fill: color ? { type: 'solid', color } : null,
  });

  /** Draws a layer of strokes, telling of its cells by the order they come in; `missing` is a colour not come yet. */
  function draw(id: string, strokes: readonly SoftStroke[], keptIn: object, missing = ''): void {
    const ctx = { getTransform: () => ({ a: 1 }), drawImage: () => told.push('map image') };
    drawSoftLayer(ctx as unknown as CanvasRenderingContext2D, {
      ...{ id, keptIn, strokes, cols: 4, rows: 4, cellPx: 50, widthPx: 200, heightPx: 200 },
      cells: (_, after) => {
        told.push(`cells ${after}`);
        return true;
      },
      fillOf: ({ fill }) => (fill?.type === 'solid' && fill.color !== missing ? fill.color : null),
    });
  }

  it('draws cells and strokes in the order they were painted, wiping only what is on the layer', () => {
    watch();
    draw('order', [stroke('order-1', 'green'), stroke('order-2', null)], {});

    expect(told).toEqual([
      'cells 0',
      'c2 image source-over',
      'c2 fill source-in green',
      'c0 image source-over',
      'cells 1',
      'c3 image source-over',
      'c3 image destination-out',
      'cells 2',
      'map image',
    ]);
  });

  it('draws again only what goes on being painted, and all of it once anything was put back', () => {
    watch();
    const keptIn = {};
    const first = [stroke('again-1', 'green'), stroke('again-2', 'blue')];
    draw('again', [...first, stroke('again-3', 'red')], keptIn);
    const cellsOf = (from: number) => told.slice(from).filter((one) => one.startsWith('cells'));
    expect(cellsOf(0)).toEqual(['cells 0', 'cells 1', 'cells 2', 'cells 3']);

    let from = told.length;
    draw('again', [...first, stroke('again-3', 'red', [2, 2, 3, 3])], keptIn);
    expect(cellsOf(from)).toEqual(['cells 3']);

    from = told.length;
    draw('again', [...first, stroke('again-3', 'red', [2, 2, 3, 3]), stroke('again-4', 'red')], keptIn);
    expect(cellsOf(from)).toEqual(['cells 3', 'cells 4']);

    for (const [strokes, held] of [[first, keptIn] as const, [[...first, stroke('again-5', 'red')], {}] as const]) {
      from = told.length;
      draw('again', strokes, held);
      expect(cellsOf(from)[0]).toBe('cells 0');
    }
  });

  it('draws a stroke whose texture had not come yet once it has', () => {
    watch();
    const keptIn = {};
    const strokes = [stroke('late-1', 'green'), stroke('late-2', 'blue')];
    draw('late', strokes, keptIn, 'green');
    expect(told.some((one) => one.includes('green'))).toBe(false);
    draw('late', strokes, keptIn);
    expect(told.some((one) => one.includes('green'))).toBe(true);
  });
});
