import type { UvttLine } from '@axe/domain/map-import/uvtt';
import { joinedLines } from '@axe/domain/map-import/wall-lines';

const line = (x1: number, y1: number, x2: number, y2: number): UvttLine => ({
  from: { x: x1, y: y1 },
  to: { x: x2, y: y2 },
});

/** The walls as the numbers of their ends, rounded, in an order of their own. */
const ends = (lines: readonly UvttLine[]) =>
  joinedLines(lines)
    .map(({ from, to }) => [from.x, from.y, to.x, to.y].map((at) => Math.round(at * 100) / 100 + 0))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);

describe('joinedLines', () => {
  it('makes one wall of stretches that run on along a line, whichever way each was drawn', () => {
    expect(ends([line(0, 0, 1, 0), line(3, 0, 2, 0), line(1, 0, 2, 0)])).toEqual([[0, 0, 3, 0]]);
    expect(ends([line(2, 5, 2, 3), line(2, 1, 2, 3)])).toEqual([[2, 1, 2, 5]]);
    expect(ends([line(0, 0, 1, 1), line(1, 1, 4, 4)])).toEqual([[0, 0, 4, 4]]);
  });

  it('makes one wall of stretches that lie over each other', () => {
    expect(ends([line(0, 0, 3, 0), line(1, 0, 2, 0), line(2, 0, 5, 0)])).toEqual([[0, 0, 5, 0]]);
  });

  it('keeps apart walls with a gap between them, a corner, and two side by side', () => {
    expect(ends([line(0, 0, 1, 0), line(1.5, 0, 3, 0)])).toHaveLength(2);
    expect(ends([line(0, 0, 3, 0), line(3, 0, 3, 3)])).toHaveLength(2);
    expect(ends([line(0, 0, 3, 0), line(0, 1, 3, 1)])).toHaveLength(2);
  });

  it('leaves the short stretches of a round wall as they turn', () => {
    const round = Array.from({ length: 12 }, (_, at) => {
      const angle = (index: number) => (index / 12) * 2 * Math.PI;
      return line(
        3 * Math.cos(angle(at)),
        3 * Math.sin(angle(at)),
        3 * Math.cos(angle(at + 1)),
        3 * Math.sin(angle(at + 1))
      );
    });

    expect(joinedLines(round)).toHaveLength(12);
  });
});
