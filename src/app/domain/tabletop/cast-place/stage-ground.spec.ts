import { isOnStage, pointOffStage, pointOnStage, StageGround } from '@axe/domain/tabletop/cast-place/stage-ground';

const CELL = 50;

function stage(over: Partial<StageGround> = {}): StageGround {
  return { width: 6, height: 3, rotate: 0, posZ: 0, location: { x: 100, y: 200 }, ...over };
}

describe('the ground a stage marks out', () => {
  it('takes in a point inside its frame and none outside it', () => {
    expect(isOnStage(stage(), { x: 125, y: 225 }, CELL)).toBe(true);
    expect(isOnStage(stage(), { x: 399, y: 349 }, CELL)).toBe(true);
    expect(isOnStage(stage(), { x: 99, y: 225 }, CELL)).toBe(false);
    expect(isOnStage(stage(), { x: 125, y: 351 }, CELL)).toBe(false);
  });

  it('turns with the frame, about the middle of its foot', () => {
    const turned = stage({ rotate: 90 });

    expect(isOnStage(turned, { x: 125, y: 225 }, CELL)).toBe(false);
    expect(isOnStage(turned, { x: 300, y: 350 }, CELL)).toBe(true);
  });

  it('reads a point of the floor as one of the stage and back again, however it is turned', () => {
    for (const rotate of [0, 30, 90, 215]) {
      const at = stage({ rotate });
      const back = pointOffStage(at, pointOnStage(at, { x: 180, y: 260 }, CELL), CELL);

      expect(back.x).toBeCloseTo(180, 6);
      expect(back.y).toBeCloseTo(260, 6);
    }
  });
});
