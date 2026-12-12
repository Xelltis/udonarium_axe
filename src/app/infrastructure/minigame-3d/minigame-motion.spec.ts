import { fitView, type MinigameRegion, type MinigameView } from '@axe/infrastructure/minigame-3d/minigame-motion';

type Vector = readonly [number, number, number];

const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vector): Vector => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** Where a point on the cloth's top falls on a canvas seen through a view, from -1 to 1 across and upright. */
function onCanvas(view: MinigameView, aspect: number, x: number, z: number): { across: number; upright: number } {
  const forward = unit(minus(view.look, view.at));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const offset = minus([x, 0, z], view.at);
  const depth = dot(offset, forward);
  const half = Math.tan((view.fov * Math.PI) / 360);
  return { across: dot(offset, right) / (depth * half * aspect), upright: dot(offset, up) / (depth * half) };
}

function cornersOf(region: MinigameRegion): { across: number; upright: number }[][] {
  return [1, 2.5].map((aspect) => {
    const view = fitView(region, aspect, 60, 36);
    return [
      onCanvas(view, aspect, region.x0, region.z0),
      onCanvas(view, aspect, region.x1, region.z0),
      onCanvas(view, aspect, region.x0, region.z1),
      onCanvas(view, aspect, region.x1, region.z1),
    ];
  });
}

const WIDE: MinigameRegion = { x0: -2, x1: 2, z0: -1, z1: 1.2 };

describe('fitView()', () => {
  it('keeps every corner of the stretch in sight, whatever the canvas’s aspect', () => {
    for (const corners of cornersOf(WIDE)) {
      for (const corner of corners) {
        expect(Math.abs(corner.across)).toBeLessThanOrEqual(1);
        expect(Math.abs(corner.upright)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('stands as near as it may, a corner reaching close to an edge of the canvas', () => {
    for (const corners of cornersOf(WIDE)) {
      const reach = Math.max(...corners.flatMap((corner) => [Math.abs(corner.across), Math.abs(corner.upright)]));
      expect(reach).toBeGreaterThan(0.93);
    }
  });

  it('looks at the middle of the stretch from the seats’ side, at the elevation asked for', () => {
    const view = fitView(WIDE, 1.6, 60, 36);
    expect(view.look[0]).toBe(0);
    expect(view.look[1]).toBe(0);
    expect(view.look[2]).toBeCloseTo(0.1, 9);
    expect(view.at[0]).toBe(0);
    expect(view.at[2]).toBeGreaterThan(view.look[2]);
    const rise = Math.atan2(view.at[1], view.at[2] - view.look[2]);
    expect((rise * 180) / Math.PI).toBeCloseTo(60, 6);
    expect(view.fov).toBe(36);
  });

  it('comes nearer a wide stretch on a wider canvas', () => {
    const narrow = fitView(WIDE, 1, 60, 36);
    const wide = fitView(WIDE, 2, 60, 36);
    expect(wide.at[1]).toBeLessThan(narrow.at[1]);
  });
});
