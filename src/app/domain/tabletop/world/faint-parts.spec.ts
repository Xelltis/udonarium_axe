import { GridType } from '@axe/domain/tabletop/grid-type';
import { surfaceFrame } from '@axe/domain/tabletop/surface-space';
import {
  FAINT_OPACITY,
  FAINT_PLATE_COLOURS,
  faintCoin,
  faintFaces,
  faintFloorPicture,
  faintModel,
  faintPlate,
  faintRangePlate,
  faintSprite,
} from '@axe/domain/tabletop/world/faint-parts';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { lyingPicture, type TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';

const FLOOR = surfaceFrame('floor', { widthPx: 1000, depthPx: 1000, wallHeightPx: 500 });

describe('the parts of a thing put out of sight', () => {
  it('draws a sprite as faint as such a thing is drawn, faint as it is already where it is, and throwing no shadow', () => {
    const sprite = { id: 'a#body', owner: 'a', opacity: 0.5 } as unknown as TableWorldSprite;

    expect(faintSprite(sprite)).toEqual({ ...sprite, opacity: 0.5 * FAINT_OPACITY, throwsNoShadow: true });
    expect(faintSprite({ ...sprite, opacity: undefined }).opacity).toBe(FAINT_OPACITY);
  });

  it('draws a model as faint as such a thing is drawn, throwing no shadow', () => {
    const model = { id: 'a', owner: 'a' } as unknown as TableWorldModel;

    expect(faintModel(model)).toEqual({ ...model, opacity: FAINT_OPACITY, throwsNoShadow: true });
    expect(faintModel({ ...model, opacity: 0.5 }).opacity).toBe(0.5 * FAINT_OPACITY);
  });

  it('marks a coin and the faces of a block to be drawn faint, and draws a picture on the floor as faint as the rest', () => {
    const coin = faintCoin({
      id: 'c',
      face: FLOOR,
      x: 0,
      y: 0,
      base: 0,
      radiusPx: 25,
      thicknessPx: 4,
      rotateDeg: 0,
      outer: { side: 'front', pictureUrl: '' },
      inner: { side: 'back', pictureUrl: '' },
      backUp: false,
    });
    const faces = faintFaces({
      walls: [{ id: 'b:0', ax: 0, ay: 0, bx: 50, by: 0, basePx: 0, topPx: 50, pictureUrl: '', tilePx: 0, glass: true }],
      caps: [
        {
          id: 'b:top',
          outline: [{ x: 0, y: 0 }],
          zPx: 50,
          facing: 'up',
          pictureUrl: '',
          tilePx: 0,
          glass: true,
        },
      ],
    });
    const picture = faintFloorPicture({
      id: 'p',
      pictureUrl: 'p.png',
      x: 0,
      y: 0,
      widthPx: 50,
      depthPx: 50,
      rotateDeg: 0,
      opacity: 0.8,
    });

    expect(coin.faint).toBe(true);
    expect([...faces.walls, ...faces.caps].every((face) => face.faint)).toBe(true);
    expect(picture.opacity).toBeCloseTo(0.8 * FAINT_OPACITY, 6);
  });

  it('draws a plate in place of a picture the page takes, of one colour as big as given', () => {
    const plate = faintPlate(100, 50, FAINT_PLATE_COLOURS.note, { x: -10, y: 5 });

    const sprite = lyingPicture({ id: 'note', kind: 'text-note', frame: FLOOR, x: 200, y: 300 }, 1, plate);

    expect(sprite.look).toEqual({ kind: 'colour', colour: FAINT_PLATE_COLOURS.note });
    expect([sprite.widthPx, sprite.heightPx]).toEqual([100, 50]);
    expect(sprite.centre.x).toBeCloseTo(200 - 10 + 50, 6);
    expect(sprite.centre.y).toBeCloseTo(300 + 5 + 25, 6);
  });

  it('makes the plate of a range lying flat as big as the ground it covers, round where it stands', () => {
    const range = { length: 2, width: 1, rotate: 0, cellPattern: '', gridType: GridType.SQUARE, squarePx: 50 };

    const circle = faintRangePlate({ ...range, type: 'CIRCLE', origin: { x: 500, y: 500 } });
    const line = faintRangePlate({ ...range, type: 'LINE', origin: { x: 500, y: 500 } });

    expect(circle).toMatchObject({ widthPx: 200, heightPx: 200, offsetX: -100, offsetY: -100 });
    expect(circle.colour).toBe(FAINT_PLATE_COLOURS.range);
    expect(line.widthPx * line.heightPx).toBeCloseTo(100 * 50, 6);
  });
});
