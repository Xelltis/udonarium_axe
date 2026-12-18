import { frameDistance, seenInFrame } from '@axe/domain/dice/dice-3d/frame-view';

const TRAY = { halfWidth: 4, halfDepth: 2 };

describe('how a frame looks at its tray', () => {
  it('stands back as far as the search has always found, for a tray of each shape', () => {
    expect(frameDistance(TRAY, 2)).toBeCloseTo(17.195661117156305, 9);
    expect(frameDistance({ halfWidth: 6, halfDepth: 6 }, 1)).toBeCloseTo(41.63872408689167, 9);
    expect(frameDistance({ halfWidth: 3, halfDepth: 5 }, 0.6)).toBeCloseTo(35.015955578032845, 9);
    expect(frameDistance({ halfWidth: 10, halfDepth: 4 }, 2.5)).toBeCloseTo(28.587096169056167, 9);
  });

  it('gives the same distance again for the same tray and aspect', () => {
    const tray = { halfWidth: 5, halfDepth: 3 };
    const first = frameDistance(tray, 1.5);
    expect(frameDistance(tray, 1.5)).toBe(first);
    expect(frameDistance(tray, 1.6)).not.toBe(first);
  });

  it('sees the middle of the tray in its middle, its left on the left and its far side on top', () => {
    expect(seenInFrame([0, 0, 0], TRAY, 2)).toEqual({ x: 0.5, y: 0.5 });
    const [left, far, high] = [
      seenInFrame([-3, 0, 0], TRAY, 2),
      seenInFrame([0, 1.5, 0], TRAY, 2),
      seenInFrame([0, 0, 1], TRAY, 2),
    ];
    expect([left.x < 0.5, left.y]).toEqual([true, 0.5]);
    expect([far.x, far.y < 0.5]).toEqual([0.5, true]);
    expect(high.y).toBeLessThan(0.5);
  });

  it('has every corner of the tray in the frame, and one of them at its edge', () => {
    const seen = [-4, 4].flatMap((x) => [-2, 2].flatMap((y) => [0, 2].map((z) => seenInFrame([x, y, z], TRAY, 2))));
    const shares = seen.flatMap(({ x, y }) => [x, y]);
    expect(Math.min(...shares)).toBeCloseTo(0, 6);
    expect(Math.max(...shares)).toBeLessThanOrEqual(1);
  });
});
