import {
  floorHeldAt,
  viewGone,
  viewOfWhole,
  viewOver,
  viewSlid,
  viewTurned,
  viewZoomed,
} from '@axe/domain/map-editor/scene-view';
import { floorPointUnder } from '@axe/domain/tabletop/camera/camera-grip';
import {
  pageOfTablePoint,
  type TableCameraView,
  tableEyeMatrix,
  type TableLayout,
  tableSceneMatrix,
} from '@axe/domain/tabletop/camera/table-camera';

const LAYOUT: TableLayout = { left: 0, top: 0, width: 900, height: 600, boardWidth: 1600, boardHeight: 1000 };

function shownAt(view: TableCameraView, x: number, y: number): { x: number; y: number } {
  return pageOfTablePoint(tableSceneMatrix(view, LAYOUT), x, y, 0);
}

function expectNear(at: { x: number; y: number } | null, x: number, y: number): void {
  expect(at!.x).toBeCloseTo(x, 0);
  expect(at!.y).toBeCloseTo(y, 0);
}

/** How high the eye is over the floor, in pixels. */
function heightOfEye(view: TableCameraView): number {
  // The eye looks from the middle of the view, as far in front of it as the perspective has it.
  return tableEyeMatrix(view, LAYOUT).invert().project({ x: 0, y: 0, z: 3000, w: 1 }).z;
}

describe('the view of a map in three dimensions', () => {
  it('shows the whole of it at first, tipped back, and near enough to fill the view one way', () => {
    const view = viewOfWhole(LAYOUT);
    const corners = [
      [0, 0],
      [1600, 0],
      [0, 1000],
      [1600, 1000],
    ].map(([x, y]) => shownAt(view, x, y));

    expect(corners.every(({ x, y }) => x >= 0 && x <= 900 && y >= 0 && y <= 600)).toBe(true);
    const wide = Math.max(...corners.map(({ x }) => x)) - Math.min(...corners.map(({ x }) => x));
    const tall = Math.max(...corners.map(({ y }) => y)) - Math.min(...corners.map(({ y }) => y));
    expect(Math.max(wide / 900, tall / 600)).toBeGreaterThan(0.85);
    expect(view.rotateX).toBeGreaterThan(20);
  });

  it('turns and tips about what is in its middle, never past edge-on nor from below', () => {
    const view = viewOfWhole(LAYOUT);
    const middle = floorPointUnder(view, LAYOUT, 450, 300)!;

    const turned = viewTurned(view, LAYOUT, 120, 40);
    expect(turned.rotateZ).not.toBe(view.rotateZ);
    expectNear(shownAt(turned, middle.x, middle.y), 450, 300);
    expect(viewTurned(view, LAYOUT, 0, 5000).rotateX).toBe(0);
    expect(viewTurned(view, LAYOUT, 0, -5000).rotateX).toBeLessThan(90);
  });

  it('brings what is under the hand nearer, and keeps it under the hand', () => {
    const view = viewOfWhole(LAYOUT);
    const held = floorPointUnder(view, LAYOUT, 300, 380)!;

    const nearer = viewZoomed(view, LAYOUT, { x: 300, y: 380 }, 1.5);
    expect(nearer.positionZ).toBeGreaterThan(view.positionZ);
    expectNear(shownAt(nearer, held.x, held.y), 300, 380);
    let far = view;
    for (let step = 0; step < 60; step++) far = viewZoomed(far, LAYOUT, { x: 450, y: 300 }, 0.8);
    expect(heightOfEye(far)).toBeLessThan(17000);
    let near = view;
    for (let step = 0; step < 60; step++) near = viewZoomed(near, LAYOUT, { x: 300, y: 380 }, 1.3);
    expect(heightOfEye(near)).toBeGreaterThan(100);
    expectNear(shownAt(near, held.x, held.y), 300, 380);
  });

  it('goes along with the point of the floor taken hold of, no higher and no lower than it was', () => {
    const view = viewZoomed(viewOfWhole(LAYOUT), LAYOUT, { x: 450, y: 300 }, 2);
    const held = floorHeldAt(view, LAYOUT, { x: 400, y: 350 })!;

    const slid = viewSlid(view, LAYOUT, held, { x: 520, y: 290 });
    expectNear(shownAt(slid, held.x, held.y), 520, 290);
    expect(heightOfEye(slid)).toBeCloseTo(heightOfEye(view), 3);
  });

  it('goes level over the floor to the right of the way it looks and ahead of it, and comes back where it was', () => {
    const view = viewTurned(viewZoomed(viewOfWhole(LAYOUT), LAYOUT, { x: 450, y: 300 }, 3), LAYOUT, 90, 30);
    const middle = floorPointUnder(view, LAYOUT, 450, 300)!;

    const right = viewGone(view, LAYOUT, 100, 0);
    expectNear(shownAt(right, middle.x, middle.y), 350, 300);
    const ahead = viewGone(view, LAYOUT, 0, 100);
    const was = shownAt(ahead, middle.x, middle.y);
    expect(was.x).toBeCloseTo(450, 0);
    expect(was.y).toBeGreaterThan(330);
    for (const gone of [right, ahead]) expect(heightOfEye(gone)).toBeCloseTo(heightOfEye(view), 3);

    const back = viewGone(viewGone(ahead, LAYOUT, 0, -60), LAYOUT, 0, -40);
    expectNear(shownAt(back, middle.x, middle.y), 450, 300);
  });

  it('goes no further than the edge of the map, and straight to a point of it asked for', () => {
    let view = viewZoomed(viewOfWhole(LAYOUT), LAYOUT, { x: 450, y: 300 }, 2);
    for (let step = 0; step < 100; step++) view = viewGone(view, LAYOUT, 0, 200);
    const middle = floorPointUnder(view, LAYOUT, 450, 300)!;
    expect(middle.y).toBeCloseTo(0, 3);

    expectNear(shownAt(viewOver(view, LAYOUT, { x: 1200, y: 700 }), 1200, 700), 450, 300);
  });

  it('takes hold of no floor by the horizon, where a pixel is a great way', () => {
    const tall = { ...LAYOUT, height: 800 };
    const flat = viewTurned(viewOfWhole(tall), tall, 0, -5000);
    expect(floorHeldAt(flat, tall, { x: 450, y: 400 })).not.toBeNull();
    expect(floorHeldAt(flat, tall, { x: 450, y: 2 })).toBeNull();
  });
});
