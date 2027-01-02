import { levelledTo, rampLaid, stairsLaid, treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { keepRelief } from '@axe/domain/map-editor/relief';
import type { ReliefLayer } from '@axe/domain/map-editor/scene';
import { createLayer } from '@axe/domain/map-editor/scene';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { overlaid } from '@axe/domain/tabletop/ground/tread-laying';
import { drawSteps } from '@axe/infrastructure/map-editor/render-steps';

const BOARD = { cols: 12, rows: 10, cellPx: 40, gridType: GridType.SQUARE };
const GRID = cellGridOf(BOARD.cols, BOARD.rows, 50, BOARD.gridType);

/** Something to draw on that writes down the colours filled with and what is written on it. */
function drawnOn(): { ctx: CanvasRenderingContext2D; fills: string[]; written: string[] } {
  const kept: Record<string, unknown> = {};
  const seen = { fills: [] as string[], written: [] as string[] };
  const acts: Record<string, (...args: never[]) => void> = {
    fill: () => seen.fills.push(kept['fillStyle'] as string),
    fillText: (text: string) => seen.written.push(text),
  };
  const ctx = new Proxy(kept, { get: (_, name: string) => kept[name] ?? acts[name] ?? (() => {}) }) as never;
  return { ctx, ...seen };
}

function layerOf(chunks: readonly GroundChunkData[]): ReliefLayer {
  const layer = createLayer('relief', 'ground') as ReliefLayer;
  keepRelief(layer, chunks);
  return layer;
}

/** Ground raised by so much over the columns given, all the way down the board. */
function raised(from: number, to: number, height: number, onto: readonly GroundChunkData[] = []): GroundChunkData[] {
  const cells = new Set<number>();
  for (let row = 0; row < GRID.rows; row++) for (let col = from; col < to; col++) cells.add(row * GRID.cols + col);
  const look = { height, face: 'rock', digs: height < 0 } as const;
  return overlaid(onto, levelledTo(onto, groundSurfaceOf(onto), treadsOfCells(cells, GRID), look));
}

describe('drawSteps()', () => {
  it('draws nothing where nothing is levelled', () => {
    const { ctx, fills, written } = drawnOn();
    drawSteps(ctx, layerOf([]), BOARD);
    expect([fills, written]).toEqual([[], []]);
  });

  it('lightens what is raised and darkens what is dug, and writes how much on each', () => {
    const { ctx, fills, written } = drawnOn();
    drawSteps(ctx, layerOf(raised(8, 11, -1.5, raised(1, 4, 2))), BOARD);
    expect(written.sort()).toEqual(['+2', '−1.5']);
    expect(fills).toHaveLength(2);
    expect(fills.filter((fill) => fill.startsWith('rgba(255'))).toHaveLength(1);
    expect(fills.filter((fill) => fill.startsWith('rgba(12'))).toHaveLength(1);
  });

  it('draws the steps of a stair in what it is made of, and a slope of earth as the ground it is made in', () => {
    const flight = { foot: { x: 8, y: 5 }, way: { x: -1, y: 0 }, length: 4, width: 2, low: 0, high: 2 };
    const ground = raised(1, 4, 2);
    const colours = (chunks: GroundChunkData[]) => {
      const { ctx, fills } = drawnOn();
      drawSteps(ctx, layerOf(overlaid(ground, chunks)), BOARD);
      return fills.filter((fill) => fill.startsWith('rgb('));
    };
    const stair = colours(stairsLaid(ground, groundSurfaceOf(ground), GRID, flight, 'timber'));
    expect(new Set(stair).size).toBeGreaterThan(5);
    expect(colours(rampLaid(ground, groundSurfaceOf(ground), GRID, flight, 'timber')).length).toBeGreaterThan(5);
    expect(colours(rampLaid(ground, groundSurfaceOf(ground), GRID, flight, 'earth'))).toEqual([]);
  });

  it('is laid out anew only once the ground is shaped otherwise', () => {
    const layer = layerOf(raised(1, 4, 2));
    const written = () => {
      const seen = drawnOn();
      drawSteps(seen.ctx, layer, BOARD);
      return seen.written;
    };
    expect(written()).toEqual(['+2']);
    expect(written()).toEqual(['+2']);
    keepRelief(layer, raised(1, 4, 3));
    expect(written()).toEqual(['+3']);
  });
});
