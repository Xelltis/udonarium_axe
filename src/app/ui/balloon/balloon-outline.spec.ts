import { BALLOON_SHAPES } from '@axe/domain/chat/balloon-shape';
import { balloonOutline } from '@axe/ui/balloon/balloon-outline';
import type { BalloonBox, BalloonOutline } from '@axe/ui/balloon/balloon-types';

const BOX: BalloonBox = { width: 160, height: 60, letter: 16 };

/** Every number a path is written with, in pairs across and down. */
function pointsOf(outline: BalloonOutline): { x: number; y: number }[] {
  const numbers = outline.strokes.flatMap((stroke) => (stroke.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number));
  return Array.from({ length: Math.floor(numbers.length / 2) }, (_, i) => ({
    x: numbers[2 * i],
    y: numbers[2 * i + 1],
  }));
}

describe('the outline of a balloon', () => {
  it('draws every shape round a box of any size, pointed anywhere, with nothing left uncounted', () => {
    for (const shape of BALLOON_SHAPES) {
      for (const [width, height] of [
        [24, 24],
        [160, 60],
        [420, 320],
      ]) {
        for (const tailAt of [0, -300, 300]) {
          const { strokes, reach } = balloonOutline(shape, { width, height, letter: 16, tailAt }, 7);
          expect(strokes.length, shape).toBeGreaterThan(0);
          expect(strokes.every((stroke) => stroke.d.length > 0 && !stroke.d.includes('NaN'))).toBe(true);
          expect([reach.side, reach.above, reach.below].every((far) => Number.isFinite(far) && far >= 0)).toBe(true);
        }
      }
    }
  });

  it('draws the balloon of one line the same each time, and that of another uneven in its own way', () => {
    expect(balloonOutline('shout', BOX, 7)).toEqual(balloonOutline('shout', BOX, 7));
    expect(balloonOutline('shout', BOX, 7)).not.toEqual(balloonOutline('shout', BOX, 8));
  });

  it('reaches as many letters out of a large box as of a small one, and twice as far round letters twice as large', () => {
    const reachOf = (box: BalloonBox) => balloonOutline('shout', box, 7).reach;
    const small = reachOf(BOX);
    const wide = reachOf({ ...BOX, width: 420, height: 200 });
    expect(Math.abs(wide.above - small.above)).toBeLessThan(BOX.letter);

    const doubled = reachOf({ width: 320, height: 120, letter: 32 });
    expect(doubled.below / small.below).toBeCloseTo(2, 1);
  });

  it('points the tail under the speaker where the box was slid off them, kept to the box', () => {
    const lowestOf = (tailAt: number) =>
      pointsOf(balloonOutline('ask', { ...BOX, tailAt }, 7)).reduce((low, point) => (point.y > low.y ? point : low));
    expect(lowestOf(-50).x).toBeLessThan(lowestOf(50).x - 50);
    expect(Math.abs(lowestOf(900).x)).toBeLessThan(BOX.width);
  });
});
