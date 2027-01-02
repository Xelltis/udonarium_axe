import { areaOf, cutOut, cutTo, isWithin } from '@axe/domain/tabletop/convex-outline';

/** A rectangle, its corners clockwise on the screen from the top left. */
const box = (x: number, y: number, width: number, height: number) => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];
const hex = Array.from({ length: 6 }, (_, k) => ({
  x: Math.cos((k * Math.PI) / 3),
  y: Math.sin((k * Math.PI) / 3),
}));
const LEAST = 1e-4;

describe('cutting one convex outline out of another', () => {
  it('leaves what lies past the sides of it, in as few pieces as may be', () => {
    const beside = cutOut(box(0, -2, 4, 4), hex, LEAST);
    expect(beside).toHaveLength(1);
    expect(areaOf(beside[0])).toBeCloseTo(areaOf(hex) / 2, 6);

    const corner = cutOut(box(0, 0, 4, 4), hex, LEAST);
    expect(corner).toHaveLength(2);
    expect(corner.reduce((sum, piece) => sum + areaOf(piece), 0)).toBeCloseTo((areaOf(hex) * 3) / 4, 6);
  });

  it('covers with its pieces all that is out of it and nothing within, whichever way it is turned', () => {
    for (let turn = 0; turn < 12; turn++) {
      const [cos, sin] = [Math.cos(turn / 4), Math.sin(turn / 4)];
      const hole = box(-0.3, -0.4, 0.9, 3).map(({ x, y }) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
      const pieces = cutOut(hole, hex, LEAST);
      const kept = pieces.reduce((sum, piece) => sum + areaOf(piece), 0);
      expect(kept + areaOf(cutTo(hole, hex))).toBeCloseTo(areaOf(hex), 3);
      for (const piece of pieces) {
        const middle = {
          x: piece.reduce((sum, { x }) => sum + x, 0) / piece.length,
          y: piece.reduce((sum, { y }) => sum + y, 0) / piece.length,
        };
        expect([isWithin(piece, middle), isWithin(hole, middle), isWithin(hex, middle)]).toEqual([true, false, true]);
      }
    }
  });

  it('leaves an outline whole that it only touches, and nothing of one that lies all within it', () => {
    expect(cutOut(box(1, -2, 4, 4), hex, LEAST)).toEqual([hex]);
    expect(cutOut(box(-2, -2, 4, 4), hex, LEAST)).toEqual([]);
  });
});
