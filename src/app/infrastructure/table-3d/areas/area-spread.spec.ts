import {
  apartFrom,
  type AreaCover,
  coverOf,
  groundUnder,
  type Heights,
  type Setting,
  sortedGround,
  spotsOver,
  type Stretch,
} from '@axe/infrastructure/table-3d/areas/area-spread';
import type { Table3dArea } from '@axe/infrastructure/table-3d/table-3d-port';

const CELL = 50;

/** An area over some cells of the board: from which column and row, and how many across and down. */
function area(column: number, row: number, across: number, down: number, more: Partial<Table3dArea> = {}): Table3dArea {
  return {
    identifier: `${column}-${row}`,
    kind: 'swamp',
    colour: null,
    density: 0.6,
    left: column * CELL,
    top: row * CELL,
    width: across * CELL,
    height: down * CELL,
    seed: 7,
    ...more,
  };
}

const sizeOf = ({ left, top, right, foot }: Stretch) => (right - left) * (foot - top);
const sum = (numbers: readonly number[]) => numbers.reduce((total, one) => total + one, 0);

/** Ground of a slope 400 by 400 rising to the east, in squares 100 across, as triangles sharing their corners. */
function slope() {
  const points: number[] = [];
  const triangles: number[] = [];
  for (let row = 0; row <= 4; row++)
    for (let column = 0; column <= 4; column++) points.push(column * 100, column * 10, row * 100);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 4; column++) {
      const at = row * 5 + column;
      triangles.push(at, at + 5, at + 1, at + 1, at + 5, at + 6);
    }
  }
  return sortedGround(points, triangles);
}

/** How large a set of triangles is as seen from above. */
function sizeFromAbove(points: Float32Array): number {
  let size = 0;
  for (let at = 0; at < points.length; at += 9) {
    const [ax, , az, bx, , bz, cx, , cz] = points.subarray(at, at + 9);
    size += Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
  }
  return size;
}

describe('areas laid over each other', () => {
  it('are drawn once where they share the ground, the first keeping what they share', () => {
    const [first, second] = [area(0, 0, 4, 4), area(2, 2, 4, 4)];
    const parts = apartFrom([first, second]);

    expect(sum(parts.filter((part) => part.area === first).map(sizeOf))).toBe(16 * CELL * CELL);
    expect(sum(parts.filter((part) => part.area === second).map(sizeOf))).toBe(12 * CELL * CELL);
  });

  it('leave nothing of one lying wholly under another', () => {
    expect(apartFrom([area(0, 0, 4, 4), area(1, 1, 2, 2)])).toHaveLength(1);
  });
});

describe('the ground under an area', () => {
  it('is cut off at its edges and lies on the slope under it', () => {
    const laid = groundUnder(slope(), apartFrom([area(1, 1, 3, 2)]));

    expect(sizeFromAbove(laid.points)).toBeCloseTo(3 * 2 * CELL * CELL, 2);
    for (let at = 0; at < laid.points.length; at += 3) {
      const [x, y, z] = laid.points.subarray(at, at + 3);
      expect(x).toBeGreaterThanOrEqual(50);
      expect(x).toBeLessThanOrEqual(200);
      expect(z).toBeGreaterThanOrEqual(50);
      expect(z).toBeLessThanOrEqual(150);
      expect(y).toBeCloseTo(x / 10, 4);
    }
  });

  it('is told of the area it belongs to, and how thick that is laid', () => {
    const laid = groundUnder(slope(), apartFrom([area(0, 0, 2, 2), area(4, 4, 2, 4, { density: 1 })]));

    const corners = laid.points.length / 3;
    expect(laid.about).toHaveLength(corners * 4);
    expect([...laid.about.subarray(0, 4)]).toEqual([50, 50, 50, 50]);
    expect([...laid.about.subarray(-4)]).toEqual([250, 300, 50, 100]);
    expect(laid.thick[0]).toBeCloseTo(0.6, 5);
    expect(laid.thick[corners - 1]).toBe(1);
  });

  it('is nothing for an area lying off the board', () => {
    expect(groundUnder(slope(), apartFrom([area(20, 20, 2, 2)])).points).toHaveLength(0);
  });
});

describe('how the areas cover the board', () => {
  /** How far in a point of the board is, by the sample it lies in. */
  function coverAt({ pixels, across, down, box }: AreaCover, x: number, y: number): number {
    const column = Math.min(Math.max(Math.floor(((x - box.x) / box.width) * across), 0), across - 1);
    const row = Math.min(Math.max(Math.floor(((y - box.y) / box.height) * down), 0), down - 1);
    return pixels[(row * across + column) * 4] / 255;
  }

  it('is whole in the middle of every cell, of a single one too, and nothing half a cell off', () => {
    for (const [across, down] of [
      [1, 1],
      [1, 4],
      [3, 2],
    ]) {
      const cover = coverOf([area(2, 2, across, down)], CELL);
      for (let column = 0; column < across; column++) {
        for (let row = 0; row < down; row++) {
          expect(coverAt(cover, (2.5 + column) * CELL, (2.5 + row) * CELL), `${across}x${down}`).toBeGreaterThan(0.99);
        }
      }
      expect(coverAt(cover, 1.5 * CELL, 2.5 * CELL)).toBe(0);
    }
  });

  it('is whole across the line where two areas meet', () => {
    const cover = coverOf([area(0, 0, 2, 2), area(2, 0, 2, 2)], CELL);
    expect(coverAt(cover, 2 * CELL, CELL)).toBeGreaterThan(0.99);
  });
});

describe('the things set out over the areas', () => {
  const heights: Heights = { heights: new Float32Array([30, 0, 0, 0]), across: 1, down: 1, stepPx: 400, x: 0, y: 0 };
  const SETTINGS: Setting[] = [
    { as: 'strewn', perCell: 3 },
    { as: 'clumps', perCell: 3, cellsPerClump: 2, reachPx: 200 },
    { as: 'rows', perCell: 4 },
  ];

  it.each(SETTINGS)('stand on the ground within their area, $as', (setting) => {
    const { count, spot } = spotsOver([area(1, 1, 3, 2)], setting, CELL, 1000, heights);

    expect(count).toBeGreaterThan(0);
    for (let at = 0; at < count; at++) {
      const [x, y, z] = spot.subarray(at * 4, at * 4 + 4);
      expect(x).toBeGreaterThanOrEqual(50);
      expect(x).toBeLessThanOrEqual(200);
      expect(z).toBeGreaterThanOrEqual(50);
      expect(z).toBeLessThanOrEqual(150);
      expect(y).toBe(30);
    }
  });

  it('are the thicker the more, but for those in rows, and no more in all than is asked for', () => {
    const countOf = (setting: Setting, density: number, most = 1000) =>
      spotsOver([area(0, 0, 4, 4, { density }), area(8, 0, 4, 4, { density })], setting, CELL, most, heights).count;

    expect(countOf(SETTINGS[0], 1)).toBeGreaterThan(countOf(SETTINGS[0], 0.3));
    expect(countOf(SETTINGS[2], 1)).toBe(countOf(SETTINGS[2], 0.3));
    expect(countOf(SETTINGS[0], 1, 20)).toBeLessThanOrEqual(20);
  });

  it('are as many to each area however large, where they are set by the area', () => {
    const areas = [area(0, 0, 1, 1), area(4, 0, 8, 8)];
    expect(spotsOver(areas, { as: 'each', count: 3 }, CELL, 1000, heights).count).toBe(6);
  });

  it('stand where they stood each time they are set out, moved along with their area', () => {
    const [here] = [spotsOver([area(0, 0, 3, 3)], SETTINGS[0], CELL, 1000, heights)];
    const there = spotsOver([area(2, 1, 3, 3)], SETTINGS[0], CELL, 1000, heights);

    expect(there.count).toBe(here.count);
    expect(there.spot[0] - here.spot[0]).toBeCloseTo(2 * CELL, 3);
    expect(there.spot[2] - here.spot[2]).toBeCloseTo(CELL, 3);
  });
});
