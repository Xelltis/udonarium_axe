import { cellOriginOffset } from '@axe/domain/map-editor/grid-cells';
import { createScene } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { floorLaidOver } from '@axe/domain/map-editor/storeys';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { cellCenterOf, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { drawStoreyFloor } from '@axe/infrastructure/map-editor/render-storeys';

interface Point {
  readonly x: number;
  readonly y: number;
}

/** How often the outline of some shapes goes round a point, counted by the way round. */
function windingOf(shapes: readonly (readonly Point[])[], { x, y }: Point): number {
  let winding = 0;
  for (const shape of shapes) {
    shape.forEach((from, at) => {
      const to = shape[(at + 1) % shape.length];
      if (from.y > y === to.y > y) return;
      if (x < from.x + ((y - from.y) / (to.y - from.y)) * (to.x - from.x)) winding += to.y > from.y ? 1 : -1;
    });
  }
  return winding;
}

/** A canvas that tells of a point whether what is drawn just now comes to show there, as paths filled and clipped to have it. */
function pointed(point: Point) {
  let shapes: Point[][] = [];
  let state = { dx: 0, dy: 0, shows: true };
  const kept: (typeof state)[] = [];
  const isIn = (rule = 'nonzero') => {
    const winding = windingOf(shapes, point);
    return rule === 'evenodd' ? winding % 2 !== 0 : winding !== 0;
  };
  const filled: boolean[] = [];
  const stroked: Point[][][] = [];
  const at = (x: number, y: number) => ({ x: x + state.dx, y: y + state.dy });
  const ctx = {
    save: () => void kept.push({ ...state }),
    restore: () => void (state = kept.pop()!),
    translate: (x: number, y: number) => void (state = { ...state, dx: state.dx + x, dy: state.dy + y }),
    beginPath: () => void (shapes = []),
    moveTo: (x: number, y: number) => void shapes.push([at(x, y)]),
    lineTo: (x: number, y: number) => void shapes[shapes.length - 1].push(at(x, y)),
    closePath: () => {},
    rect: (x: number, y: number, w: number, h: number) =>
      void shapes.push([at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)]),
    clip: (rule?: string) => void (state = { ...state, shows: state.shows && isIn(rule) }),
    fill: () => void filled.push(state.shows && isIn()),
    stroke: () => void stroked.push(shapes),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, shows: () => state.shows, filled, stroked, kept };
}

describe('the floor of a storey on the plan', () => {
  const scene = createScene(8, 8, 50, GridType.HEX_VERTICAL);
  const grid = cellGridOf(8, 8, 50, GridType.HEX_VERTICAL);
  const cells = new Set(Array.from({ length: 64 }, (_, cell) => cell));
  /** A stair two cells wide and three long from the third column and the fourth row on. */
  const well = [
    { x: 2, y: 3 },
    { x: 4, y: 3 },
    { x: 4, y: 6 },
    { x: 2, y: 6 },
  ];
  const inFrom = (x: number, y: number) => {
    const corner = cellOriginOffset(scene.gridType, 50);
    return { x: x * 50 + corner.x, y: y * 50 + corner.y };
  };

  function paintedAt(point: Point, wells: readonly (typeof well)[], walls: readonly SceneThing[] = []) {
    const canvas = pointed(point);
    let isPainted = false;
    const laid = floorLaidOver(cells, wells, walls, grid);
    drawStoreyFloor(canvas.ctx, scene, laid, grid, () => (isPainted = canvas.shows()));
    expect(canvas.kept).toEqual([]);
    return { isPainted, ...canvas };
  }

  it('is painted up to the very sides of a stair and not on it', () => {
    const [on, beside] = [inFrom(2.1, 4.5), inFrom(1.85, 4.5)];

    expect([on, beside].map((point) => paintedAt(point, [well]).isPainted)).toEqual([false, true]);
    expect([on, beside].map((point) => paintedAt(point, []).isPainted)).toEqual([true, true]);
  });

  it('has a line drawn round the stair besides that round the floor', () => {
    const round = (wells: readonly (typeof well)[]) => paintedAt({ x: 0, y: 0 }, wells).stroked;

    expect(round([])).toHaveLength(1);
    const [, line] = round([well]);
    const xs = line.flat().map(({ x }) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(100, 6);
  });

  it('ends at the walls round it, in the middle of their cells, and is not painted out past them', () => {
    const wallOn = (cell: number): SceneThing => {
      const { x, y } = cellCenterOf(grid, cell);
      return { ...bundledThing(placeableModelOf('plaster_wall')!, 'wall'), id: `${cell}`, x: x / 50, y: y / 50 };
    };
    const topRow = Array.from({ length: 8 }, (_, cell) => wallOn(cell));
    const { x, y } = cellCenterOf(grid, 3);
    const on = (aside: number) => inFrom(x / 50, y / 50 + aside);
    expect([-0.3, 0.3].map((aside) => paintedAt(on(aside), [], topRow).isPainted)).toEqual([false, true]);
    expect([-0.3, 0.3].map((aside) => paintedAt(on(aside), []).isPainted)).toEqual([true, true]);
  });

  it('is nothing where no floor is laid', () => {
    const canvas = pointed({ x: 100, y: 100 });
    drawStoreyFloor(canvas.ctx, scene, { slabs: [], wells: [well] }, grid, () => expect.unreachable());
    expect(canvas.filled).toEqual([]);
  });
});
