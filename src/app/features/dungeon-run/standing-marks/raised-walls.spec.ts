import type { WallSeen } from '@axe/domain/rules5e/standing-looks';
import { ringAround } from '@axe/domain/rules5e/walls';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import type { SpellWallShape } from '@axe/domain/tabletop/world/spell-walls';
import { raisedWalls, stretchesOf } from '@axe/features/dungeon-run/standing-marks/raised-walls';

const COLS = 12;
const GRID = cellGridOf(COLS, 12, 50, GridType.SQUARE);
const cell = (col: number, row: number): number => row * COLS + col;
const LINE = [cell(2, 3), cell(3, 3), cell(4, 3), cell(5, 3)];
const RING = ringAround(GRID, cell(5, 5), 2);

const wallOf = (over: Partial<WallSeen> = {}): WallSeen => ({
  stuff: 'flame',
  as: 'sheet',
  run: LINE,
  on: LINE,
  feet: 20,
  ...over,
});
const flat = () => 0;
const shapeOf = <K extends SpellWallShape['is']>(wall: WallSeen, is: K, footOf: (at: number) => number = flat) => {
  const [raised] = raisedWalls('w', GRID, wall, footOf);
  if (raised.shape.is !== is) throw new Error(`a ${raised.shape.is}`);
  return raised.shape as Extract<SpellWallShape, { is: K }>;
};

describe('stretchesOf', () => {
  it('runs a whole wall as one, and a whole ring round to where it began', () => {
    expect(stretchesOf(GRID, LINE, LINE)).toEqual({ stretches: [LINE], closed: false });
    expect(stretchesOf(GRID, RING, RING)).toEqual({ stretches: [RING], closed: true });
  });

  it('breaks a wall where a part of it is gone', () => {
    const on = LINE.filter((_, nth) => nth !== 1);
    expect(stretchesOf(GRID, LINE, on)).toEqual({ stretches: [[LINE[0]], LINE.slice(2)], closed: false });
  });

  it('runs what is left of a broken ring on past where it began', () => {
    const gone = RING[3];
    const { stretches, closed } = stretchesOf(
      GRID,
      RING,
      RING.filter((one) => one !== gone)
    );
    expect(closed).toBe(false);
    expect(stretches).toEqual([[...RING.slice(4), ...RING.slice(0, 3)]]);
  });

  it('breaks a wall where the cells it runs over do not lie against each other', () => {
    const run = [cell(1, 1), cell(2, 1), cell(5, 1)];
    expect(stretchesOf(GRID, run, run).stretches).toEqual([[cell(1, 1), cell(2, 1)], [cell(5, 1)]]);
  });
});

describe('raisedWalls', () => {
  it('stands a sheet through the middles of its cells, its ends out to the edges of the last of them', () => {
    const { points, closed, thickPx } = shapeOf(wallOf(), 'sheet', (at) => at);
    expect(points[0]).toEqual({ x: 100, y: 175, z: LINE[0] });
    expect(points[1]).toEqual({ x: 175, y: 175, z: LINE[1] });
    expect(points[3]).toEqual({ x: 300, y: 175, z: LINE[3] });
    expect([closed, thickPx]).toEqual([false, 17]);
    expect(raisedWalls('w', GRID, wallOf(), flat)[0]).toMatchObject({ id: 'w/0', highPx: 200, faint: false });
  });

  it('draws one that slants out to the corner of the last cell, and one of a single cell across it', () => {
    const slant = [cell(1, 1), cell(2, 2)];
    expect(shapeOf(wallOf({ run: slant, on: slant }), 'sheet').points).toEqual([
      { x: 50, y: 50, z: 0 },
      { x: 150, y: 150, z: 0 },
    ]);
    const one = [cell(1, 1)];
    expect(shapeOf(wallOf({ run: one, on: one }), 'sheet').points).toEqual([
      { x: 50, y: 75, z: 0 },
      { x: 100, y: 75, z: 0 },
    ]);
  });

  it('stands each stretch of a broken wall by itself, and nothing of one gone whole', () => {
    const on = LINE.filter((_, nth) => nth !== 1);
    expect(raisedWalls('w', GRID, wallOf({ on }), flat).map(({ id }) => id)).toEqual(['w/0', 'w/1']);
    expect(raisedWalls('w', GRID, wallOf({ on: [] }), flat)).toEqual([]);
  });

  it('stands a dome about the middle of the ring it runs, wherever it is broken', () => {
    const whole = shapeOf(wallOf({ as: 'dome', run: RING, on: RING }), 'dome');
    expect(whole.middle.x).toBeCloseTo(275);
    expect(whole.middle.y).toBeCloseTo(275);
    expect(whole.radiusPx).toBeGreaterThan(110);
    expect(whole.radiusPx).toBeLessThan(140);
    const broken = shapeOf(wallOf({ as: 'dome', run: RING, on: RING.slice(2) }), 'dome');
    expect([broken.middle, broken.radiusPx]).toEqual([whole.middle, whole.radiusPx]);
    expect(broken.edges.length).toBeLessThan(whole.edges.length);
  });

  it('hangs a globe whole, as high up as it is, where a dome has no half below', () => {
    const [globe, dome] = (['globe', 'dome'] as const).map((as) =>
      shapeOf(wallOf({ as, run: RING, on: RING, up: 15 }), 'dome')
    );
    expect([globe.isWhole, dome.isWhole, globe.middle.z]).toEqual([true, undefined, 150]);
  });

  it('goes down a ramp by steps, a block for each cell of it, the lower the further from the brink', () => {
    const run = [cell(2, 3), cell(2, 4), cell(3, 3), cell(3, 4), cell(4, 3), cell(4, 4)];
    const steps = raisedWalls(
      'w',
      GRID,
      wallOf({ stuff: 'stone', as: 'steps', run, on: run.slice(1), feet: 3, from: cell(1, 3) }),
      (at) => at
    );
    expect(steps.map(({ id, highPx }) => [id, highPx])).toEqual([
      ['w/1', 30],
      ['w/2', 20],
      ['w/3', 20],
      ['w/4', 10],
      ['w/5', 10],
    ]);
    expect(steps[0].shape).toMatchObject({ is: 'block', footPx: cell(2, 4) });
  });

  it('lays a slab on the highest ground under it, and stands a block on the lowest', () => {
    const footOf = (at: number) => (at === LINE[1] ? -100 : 10);
    expect(shapeOf(wallOf({ as: 'slab', feet: 0.6 }), 'block', footOf).footPx).toBe(10);
    expect(shapeOf(wallOf({ as: 'block' }), 'block', footOf).footPx).toBe(-100);
    expect(shapeOf(wallOf({ as: 'block', up: 10 }), 'block', footOf).footPx).toBe(0);
  });

  it('carries the bands of a wall and whether it is only where one would stand', () => {
    const [raised] = raisedWalls('w', GRID, wallOf({ stuff: 'prism', bands: ['#f00', '#00f'] }), flat, true);
    expect(raised).toMatchObject({ stuff: 'prism', bands: ['#f00', '#00f'], faint: true });
  });

  it('stands a wall on a board of hexes through the middles of those', () => {
    const hexes = cellGridOf(COLS, 12, 50, GridType.HEX_VERTICAL);
    const [raised] = raisedWalls('w', hexes, wallOf({ as: 'block' }), flat);
    expect(raised.shape.is === 'block' && raised.shape.parts.every((part) => part.length === 6)).toBe(true);
    expect(raisedWalls('w', hexes, wallOf(), flat)).toHaveLength(1);
  });
});
