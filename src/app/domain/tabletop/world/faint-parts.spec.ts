import { surfaceFrame } from '@axe/domain/tabletop/surface-space';
import {
  FAINT_OPACITY,
  faintCoin,
  faintFaces,
  faintFloorPicture,
  faintModel,
  faintSprite,
} from '@axe/domain/tabletop/world/faint-parts';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';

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
});
