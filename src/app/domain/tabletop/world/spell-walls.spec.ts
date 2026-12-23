import {
  outerEdgesOf,
  type SpellWallShape,
  spellWallTriangles,
  type TableWorldSpellWall,
} from '@axe/domain/tabletop/world/spell-walls';

const wallOf = (shape: SpellWallShape, over: Partial<TableWorldSpellWall> = {}): TableWorldSpellWall => ({
  id: 'w',
  stuff: 'flame',
  shape,
  highPx: 100,
  faint: false,
  ...over,
});
const at = (x: number, y: number, z = 0) => ({ x, y, z });
const square = (x: number, y: number, size = 50) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

/** The corners of a wall's triangles, as points. */
function cornersOf(wall: TableWorldSpellWall): { x: number; y: number; z: number }[] {
  const { points } = spellWallTriangles(wall);
  return Array.from({ length: points.length / 3 }, (_, nth) =>
    at(points[nth * 3], points[nth * 3 + 1], points[nth * 3 + 2])
  );
}

/** How far some corners reach each way. */
function reachOf(corners: readonly { x: number; y: number; z: number }[]) {
  const span = (key: 'x' | 'y' | 'z') => [
    Math.round(Math.min(...corners.map((one) => one[key]))),
    Math.round(Math.max(...corners.map((one) => one[key]))),
  ];
  return { x: span('x'), y: span('y'), z: span('z') };
}

describe('spellWallTriangles', () => {
  const SHEET: SpellWallShape = {
    is: 'sheet',
    points: [at(0, 0, 10), at(100, 0, 10), at(100, 100, 30)],
    thickPx: 20,
    closed: false,
  };

  it('stands a sheet so thick on the ground each of its points is at', () => {
    const corners = cornersOf(wallOf(SHEET));
    expect(reachOf(corners)).toEqual({ x: [0, 110], y: [-10, 100], z: [10, 130] });
    const above = corners.filter(({ x, y }) => Math.abs(x - 100) <= 10.1 && Math.abs(y - 100) < 0.1);
    expect(reachOf(above).z).toEqual([30, 130]);
  });

  it('tells each corner how far along and up it is, of the whole of it as well', () => {
    const { runs, rises, across, caps } = spellWallTriangles(wallOf(SHEET));
    const along = runs.filter((_, nth) => nth % 2 === 0);
    const upOf = (cap: number) => runs.filter((_, nth) => nth % 2 === 1 && caps[(nth - 1) / 2] === cap);
    expect([Math.min(...upOf(0)), Math.max(...upOf(0))]).toEqual([0, 100]);
    expect([Math.min(...upOf(1)), Math.max(...upOf(1))]).toEqual([100, 120]);
    expect(rises.filter((_, nth) => caps[nth] === 1).every((rise) => rise === 1)).toBe(true);
    expect(Math.max(...along)).toBeGreaterThanOrEqual(200);
    expect(Math.max(...rises)).toBe(1);
    expect(Math.min(...across)).toBe(0);
    expect(new Set(caps)).toEqual(new Set([0, 1]));
    expect(across[along.indexOf(100)]).toBeCloseTo(0.5);
  });

  it('goes round to where it began where it is closed, and shuts its ends where it is not', () => {
    const round = { ...SHEET, points: [at(0, 0), at(100, 0), at(100, 100), at(0, 100)] };
    const count = (shape: SpellWallShape) => cornersOf(wallOf(shape)).length / 3;
    expect(count({ ...round, closed: true })).toBe(4 * 6);
    expect(count({ ...round, closed: false })).toBe(3 * 6 + 2 * 2);
  });

  it('draws no sheet through a single point', () => {
    expect(cornersOf(wallOf({ ...SHEET, points: [at(0, 0)] }))).toEqual([]);
  });

  it('keeps a corner turned sharply back from running off to a spike', () => {
    const back: SpellWallShape = { ...SHEET, points: [at(0, 0), at(100, 0), at(0, 4)] };
    expect(reachOf(cornersOf(wallOf(back))).x[1]).toBeLessThanOrEqual(120);
  });

  it('draws a wall of bands a strip for each, from the ground up', () => {
    const { bands, rises } = spellWallTriangles(wallOf(SHEET, { bands: ['#f00', '#0f0', '#00f', '#fff'] }));
    const risesOf = (band: number) => rises.filter((_, nth) => bands[nth] === band && nth < 24);
    expect([Math.min(...risesOf(0)), Math.max(...risesOf(0))]).toEqual([0, 0.25]);
    expect([Math.min(...risesOf(3)), Math.max(...risesOf(3))]).toEqual([0.75, 1]);
  });

  it('stands a block over its cells with nothing between them', () => {
    const block: SpellWallShape = { is: 'block', parts: [square(0, 0), square(50, 0)], footPx: 5 };
    const corners = cornersOf(wallOf(block));
    expect(reachOf(corners)).toEqual({ x: [0, 100], y: [0, 50], z: [5, 105] });
    expect(corners.length / 3).toBe(2 * 2 + 6 * 2);
    const { runs, caps } = spellWallTriangles(wallOf(block));
    const over = corners.flatMap(({ x, y }, nth) => (caps[nth] === 1 ? [[x, y]] : []));
    expect(
      runs.flatMap((_, nth) => (nth % 2 === 0 && caps[nth / 2] === 1 ? [[runs[nth], runs[nth + 1]]] : []))
    ).toEqual(over);
  });

  it('draws a dome from the circle about its middle up to a point over it', () => {
    const middle = at(75, 75, 20);
    const edges = outerEdgesOf([square(50, 0), square(100, 50), square(50, 100), square(0, 50)], middle);
    const corners = cornersOf(wallOf({ is: 'dome', middle, radiusPx: 80, edges }));
    const foot = corners.filter(({ z }) => z === 20);
    expect(foot.every(({ x, y }) => Math.abs(Math.hypot(x - 75, y - 75) - 80) < 0.001)).toBe(true);
    expect(reachOf(corners).z).toEqual([20, 120]);
    expect(corners.filter(({ z }) => z === 120).every(({ x, y }) => Math.hypot(x - 75, y - 75) < 0.001)).toBe(true);
    const { runs, across } = spellWallTriangles(wallOf({ is: 'dome', middle, radiusPx: 80, edges }));
    const spread = corners.map((_, nth) => Math.hypot(runs[nth * 2] - 75, runs[nth * 2 + 1] - 75));
    expect(corners.every(({ z }, nth) => z !== 120 || spread[nth] < 0.001)).toBe(true);
    expect(corners.every(({ z }, nth) => z !== 20 || Math.abs(spread[nth] - 40 * Math.PI) < 0.001)).toBe(true);
    expect(new Set(across)).toEqual(new Set([0.5]));
  });

  it('draws a globe the same below its middle as above it, in as much height', () => {
    const middle = at(75, 75, 20);
    const edges = outerEdgesOf([square(50, 0), square(100, 50), square(50, 100), square(0, 50)], middle);
    const dome = cornersOf(wallOf({ is: 'dome', middle, radiusPx: 80, edges }));
    const globe = cornersOf(wallOf({ is: 'dome', middle, radiusPx: 80, edges, isWhole: true }));
    expect([reachOf(globe).z, globe.length]).toEqual([[20, 120], dome.length * 2]);
    const wide = globe.filter(({ x, y }) => Math.abs(Math.hypot(x - 75, y - 75) - 80) < 0.001);
    expect(wide.length > 0 && wide.every(({ z }) => Math.abs(z - 70) < 0.001)).toBe(true);
    const mirrored = globe.filter(({ z }) => z < 70).length;
    expect(mirrored).toBe(globe.filter(({ z }) => z > 70).length);
    const { rises } = spellWallTriangles(wallOf({ is: 'dome', middle, radiusPx: 80, edges, isWhole: true }));
    expect([Math.min(...rises), Math.max(...rises)]).toEqual([0, 1]);
  });
});

describe('outerEdgesOf', () => {
  const RING = [
    square(0, 0),
    square(50, 0),
    square(100, 0),
    square(0, 50),
    square(100, 50),
    square(0, 100),
    square(50, 100),
    square(100, 100),
  ];
  const MIDDLE = { x: 75, y: 75 };

  it('takes the edges round the outside of a ring, and none of those round its inside', () => {
    const edges = outerEdgesOf(RING, MIDDLE);
    expect(edges).toHaveLength(12);
    expect(edges.every(([a, b]) => [a, b].every(({ x, y }) => [0, 150].includes(x) || [0, 150].includes(y)))).toBe(
      true
    );
  });

  it('leaves a gap where a cell of it is gone', () => {
    const edges = outerEdgesOf(
      RING.filter((_, nth) => nth !== 1),
      MIDDLE
    );
    expect(edges).toHaveLength(11);
    expect(edges.some(([a, b]) => a.y === 0 && b.y === 0 && Math.min(a.x, b.x) === 50)).toBe(false);
  });
});
