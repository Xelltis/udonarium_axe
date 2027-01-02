import { levelledTo, treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { keepRelief } from '@axe/domain/map-editor/relief';
import { createLayer, createScene, type ImageLayer, type ReliefLayer } from '@axe/domain/map-editor/scene';
import type { WallCell } from '@axe/domain/map-editor/wall-plan';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { traceShape } from '@axe/domain/tabletop/shape-path';
import { cellsPath } from '@axe/infrastructure/map-editor/cell-outline';
import { renderScene } from '@axe/infrastructure/map-editor/render-scene';
import { drawSteps } from '@axe/infrastructure/map-editor/render-steps';
import { renderWalls } from '@axe/infrastructure/map-editor/render-walls';
import { fillCells } from '@axe/infrastructure/tabletop/vision/vision-overlay-render';

const SIDE = 8;
const GRIDS = [
  { name: 'square', type: GridType.SQUARE },
  { name: 'hex', type: GridType.HEX_VERTICAL },
] as const;
const ALL = Array.from({ length: SIDE * SIDE }, (_, cell) => cell);

/** A canvas that counts, path by path, the shapes added to it and how often it was told to close one. */
function counting(): { ctx: CanvasRenderingContext2D; paths: { shapes: number; closed: number }[] } {
  const paths = [{ shapes: 0, closed: 0 }];
  const now = () => paths[paths.length - 1];
  const acts: Record<string, () => void> = {
    beginPath: () => paths.push({ shapes: 0, closed: 0 }),
    moveTo: () => now().shapes++,
    rect: () => now().shapes++,
    closePath: () => now().closed++,
  };
  const kept: Record<string, unknown> = {};
  const ctx = new Proxy(kept, { get: (_, name: string) => kept[name] ?? acts[name] ?? (() => {}) }) as never;
  return { ctx, paths };
}

const helpers = { texturePattern: () => null, stampImage: () => null, rasterImage: () => ({}) as CanvasImageSource };

/** Everything that adds shapes by the cell to one path. */
const DRAWERS: Record<string, (ctx: CanvasRenderingContext2D, type: GridType) => void> = {
  'the cells of a room': (ctx, type) => cellsPath(ctx, cellGridOf(SIDE, SIDE, 50, type), ALL),
  'the ground nobody has walked': (ctx, type) => fillCells(ctx, cellGridOf(SIDE, SIDE, 50, type), () => true),
  'levelled ground': (ctx, type) => {
    const layer = createLayer('relief', 'ground') as ReliefLayer;
    const treads = treadsOfCells(new Set(ALL), cellGridOf(SIDE, SIDE, 50, type));
    keepRelief(layer, levelledTo([], groundSurfaceOf([]), treads, { height: 2, face: 'rock', digs: false }));
    drawSteps(ctx, layer, { cols: SIDE, rows: SIDE, cellPx: 40, gridType: type });
  },
  walls: (ctx) => {
    const cells = ALL.map((x): WallCell => ({
      x,
      y: 1,
      look: '',
      kit: 'stone',
      owner: `${x}`,
      runs: [{ x: x + 1, y: 1 }],
    }));
    renderWalls(ctx, cells, 40, () => null);
  },
  'a picture cut to its cells': (ctx, type) => {
    const layer = createLayer('image', 'pictures') as ImageLayer;
    const [w, h] = [SIDE * 40, SIDE * 40];
    const picture = { id: 'i', imageIdentifier: 'a', x: w / 2, y: h / 2, w, h, rotation: 0, opacity: 1 };
    layer.items = [{ ...picture, clipToCells: true }] as never;
    renderScene(ctx, { ...createScene(SIDE, SIDE, 40, type), layers: [layer] }, helpers, { drawGrid: false });
  },
};

describe('a path of many shapes', () => {
  // A browser measures a path over again each time it is told to close a shape of it, so closing them one by one takes
  // four times as long for twice as many: whole seconds on a large map, at every redraw.
  for (const [name, draw] of Object.entries(DRAWERS)) {
    for (const grid of GRIDS) {
      it(`is never told to close each of them: ${name}, on a ${grid.name} grid`, () => {
        const { ctx, paths } = counting();
        draw(ctx, grid.type);
        expect(paths.filter(({ shapes, closed }) => shapes > 1 && closed > 0)).toEqual([]);
        expect(paths.some(({ shapes }) => shapes > 1)).toBe(true);
      });
    }
  }

  it('goes round each shape and back to where it began', () => {
    const drawn: string[] = [];
    const sink = {
      moveTo: (x: number, y: number) => drawn.push(`M${x},${y}`),
      lineTo: (x: number, y: number) => drawn.push(`L${x},${y}`),
    };
    traceShape(sink, [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
    ]);
    traceShape(sink, []);
    expect(drawn).toEqual(['M0,0', 'L4,0', 'L4,3', 'L0,0']);
  });
});
