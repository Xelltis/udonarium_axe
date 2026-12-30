import { viewOfWhole, viewSlid, viewTurned, viewZoomed } from '@axe/domain/map-editor/scene-view';
import { floorPointUnder } from '@axe/domain/tabletop/camera/camera-grip';
import {
  pageOfTablePoint,
  type TableCameraView,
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
    expect(Number.isFinite(far.positionX) && far.positionZ >= -14000).toBe(true);
  });

  it('slides with the point of the floor taken hold of', () => {
    const view = viewOfWhole(LAYOUT);
    const held = floorPointUnder(view, LAYOUT, 400, 350)!;

    expectNear(shownAt(viewSlid(view, LAYOUT, held, { x: 520, y: 290 }), held.x, held.y), 520, 290);
  });
});
