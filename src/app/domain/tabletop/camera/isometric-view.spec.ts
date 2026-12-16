import { boardPointInMiddle, facingAboutMiddle, isometricTurnOf } from '@axe/domain/tabletop/camera/isometric-view';
import {
  DEFAULT_TABLE_CAMERA_VIEW,
  pageOfTablePoint,
  type TableCameraView,
  type TableLayout,
  tableSceneMatrix,
} from '@axe/domain/tabletop/camera/table-camera';

const LAYOUT: TableLayout = { left: 40, top: 20, width: 1280, height: 720, boardWidth: 1600, boardHeight: 1000 };

const onPage = (view: TableCameraView, point: { x: number; y: number }) =>
  pageOfTablePoint(tableSceneMatrix(view, LAYOUT), point.x, point.y, 0);

describe('isometricTurnOf', () => {
  it('faces the corner nearest to the way a view faces', () => {
    expect([10, 45, 89, 91, 180, -10, -89].map(isometricTurnOf)).toEqual([45, 45, 45, 135, 225, -45, -45]);
  });
});

describe('facingAboutMiddle', () => {
  const view: TableCameraView = {
    ...DEFAULT_TABLE_CAMERA_VIEW,
    positionX: -260,
    positionY: 130,
    positionZ: -700,
    rotateX: 40,
    rotateZ: 25,
  };

  it('keeps what is at the middle of the view there as it is turned, tilted and drawn without perspective', () => {
    const middle = boardPointInMiddle(view, LAYOUT);

    for (const facing of [
      { rotateZ: 135 },
      { rotateX: 0, rotateZ: 0 },
      { rotateX: 55, rotateZ: 45, orthographic: true },
    ]) {
      const faced = facingAboutMiddle(view, LAYOUT, facing);
      const landed = onPage(faced, middle);

      expect(faced).toMatchObject({ ...facing, positionZ: view.positionZ });
      expect(landed.x).toBeCloseTo(LAYOUT.left + LAYOUT.width / 2, 3);
      expect(landed.y).toBeCloseTo(LAYOUT.top + LAYOUT.height / 2, 3);
    }
  });

  it('turns about the edge of the board where the middle of the view lies past it', () => {
    const past = { ...view, positionX: 9000, positionY: 0 };

    const middle = boardPointInMiddle(past, LAYOUT);

    expect(middle.x).toBeGreaterThanOrEqual(0);
    expect(middle.y).toBeLessThanOrEqual(LAYOUT.boardHeight);
    const landed = onPage(facingAboutMiddle(past, LAYOUT, { rotateZ: 115 }), middle);
    expect(landed.x).toBeCloseTo(LAYOUT.left + LAYOUT.width / 2, 3);
  });
});
