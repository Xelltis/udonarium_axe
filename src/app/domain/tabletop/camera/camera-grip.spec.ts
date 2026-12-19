import { floorPointUnder, slideBringing } from '@axe/domain/tabletop/camera/camera-grip';
import {
  cameraDepth,
  DEFAULT_TABLE_CAMERA_VIEW,
  pageOfTablePoint,
  type TableCameraView,
  type TableLayout,
  tableSceneMatrix,
} from '@axe/domain/tabletop/camera/table-camera';
import { TABLE_PERSPECTIVE_PX } from '@axe/domain/tabletop/physical-scale';
import { describe, expect, it } from 'vitest';

/** As near as the wheel brings the camera over the usual cell. */
const NEAREST_Z = TABLE_PERSPECTIVE_PX * 0.8;

const LAYOUT: TableLayout = { left: 0, top: 0, width: 1280, height: 720, boardWidth: 2000, boardHeight: 1500 };

/** Where a point of the floor is drawn once `view` has been slid by as much as `slideBringing` asks. */
function landing(view: TableCameraView, point: { x: number; y: number }, pageX: number, pageY: number) {
  const slide = slideBringing(view, LAYOUT, point, pageX, pageY);
  const after = { ...view, positionX: view.positionX + slide.x, positionY: view.positionY + slide.y };
  const page = pageOfTablePoint(tableSceneMatrix(after, LAYOUT), point.x, point.y, 0);
  return { x: page.x, y: page.y };
}

/** The row of the page down its middle nearest the horizon of `view` that still shows the floor. */
function rowAtHorizon(view: TableCameraView): number {
  let row = LAYOUT.height / 2;
  while (row > -10000 && floorPointUnder(view, LAYOUT, LAYOUT.width / 2, row - 1)) row -= 1;
  return row;
}

describe('floorPointUnder', () => {
  it('finds the point of the floor drawn at a point of the page, tilted or not', () => {
    for (const view of [DEFAULT_TABLE_CAMERA_VIEW, { ...DEFAULT_TABLE_CAMERA_VIEW, rotateX: 0, rotateZ: 0 }]) {
      const point = floorPointUnder(view, LAYOUT, 400, 500)!;
      const drawn = pageOfTablePoint(tableSceneMatrix(view, LAYOUT), point.x, point.y, 0);

      expect(drawn.x).toBeCloseTo(400, 3);
      expect(drawn.y).toBeCloseTo(500, 3);
    }
  });

  it('finds no floor above the horizon of a view tilted far over', () => {
    const view = { ...DEFAULT_TABLE_CAMERA_VIEW, rotateX: 80, positionZ: 0 };

    expect(floorPointUnder(view, LAYOUT, 640, 0)).not.toBeNull();
    expect(floorPointUnder(view, LAYOUT, 640, -2000)).toBeNull();
  });
});

describe('slideBringing', () => {
  const views: [string, TableCameraView][] = [
    ['as the table opens', DEFAULT_TABLE_CAMERA_VIEW],
    ['brought near', { ...DEFAULT_TABLE_CAMERA_VIEW, positionZ: NEAREST_Z }],
    ['taken far back', { ...DEFAULT_TABLE_CAMERA_VIEW, positionZ: -6000 }],
    [
      'laid flat without perspective',
      { ...DEFAULT_TABLE_CAMERA_VIEW, rotateX: 0, orthographic: true, positionZ: 1500 },
    ],
  ];

  it.each(views)('brings a point of the floor to the point of the page asked, in a view %s', (_, view) => {
    const point = floorPointUnder(view, LAYOUT, 300, 600)!;

    const landed = landing(view, point, 340, 570);

    expect(landed.x).toBeCloseTo(340, 2);
    expect(landed.y).toBeCloseTo(570, 2);
  });

  it('slides a view brought near by less than the pointer moves, as the floor is drawn larger there', () => {
    const near = { ...DEFAULT_TABLE_CAMERA_VIEW, positionZ: NEAREST_Z };
    const point = floorPointUnder(near, LAYOUT, 640, 360)!;

    const slide = slideBringing(near, LAYOUT, point, 740, 360);

    expect(slide.x).toBeGreaterThan(0);
    expect(slide.x).toBeLessThan(100);
  });

  it('slides a point drawn at the horizon no further than one drawn four times smaller than the middle of the board', () => {
    const view = { ...DEFAULT_TABLE_CAMERA_VIEW, rotateX: 78 };
    const row = rowAtHorizon(view);
    const far = floorPointUnder(view, LAYOUT, 640, row)!;

    const slide = slideBringing(view, LAYOUT, far, 740, row);

    expect(slide.x).toBeGreaterThan(0);
    expect(slide.x).toBeLessThanOrEqual((100 * 4 * cameraDepth(view.positionZ)) / TABLE_PERSPECTIVE_PX + 1e-6);
  });
});
