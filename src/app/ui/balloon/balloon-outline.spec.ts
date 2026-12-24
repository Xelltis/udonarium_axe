import { BALLOON_SHAPES, type BalloonShape } from '@axe/domain/chat/balloon-shape';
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

  it('fills the body of every shape with a ground given it, every part of it, and leaves its edge and what it is decked with', () => {
    const ground = '#e93d82';
    const GROUNDED: Record<BalloonShape, number> = {
      normal: 3,
      shout: 1,
      scream: 1,
      flash: 1,
      ask: 3,
      falter: 3,
      whisper: 1,
      thought: 3,
      melody: 3,
      love: 1,
      dread: 1,
      device: 3,
    };
    for (const shape of BALLOON_SHAPES) {
      const own = balloonOutline(shape, BOX, 7).strokes;
      const grounded = balloonOutline(shape, BOX, 7, ground).strokes;

      const lines = (strokes: typeof own) => strokes.map(({ d, stroke, width, dash }) => ({ d, stroke, width, dash }));
      expect(lines(grounded), shape).toEqual(lines(own));
      const filled = grounded.filter((stroke, i) => stroke.fill !== own[i].fill);
      expect(filled.length, shape).toBe(GROUNDED[shape]);
      expect(
        filled.every((stroke) => stroke.fill.startsWith(ground)),
        shape
      ).toBe(true);
    }
  });

  it('keeps what a shape is decked with in its own colours on a ground, and a see-through body see-through', () => {
    const fillsOf = (shape: BalloonShape) => balloonOutline(shape, BOX, 7, '#30a46c').strokes.map((one) => one.fill);

    expect(fillsOf('scream')[0]).toBe('#d4192b');
    expect(fillsOf('love')).toContain('#e8558c');
    expect(fillsOf('flash')).toContain('#15151b');
    expect(fillsOf('melody')).toContain('#b8730a');
    expect(fillsOf('whisper')).toContain('#30a46cf0');
  });
});
