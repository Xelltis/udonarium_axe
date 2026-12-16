import {
  perimeterSegments,
  rectangleSegments,
  segmentBlocks,
  segmentClear,
  segmentClearBetween,
  segmentsAbove,
  segmentsCross,
  TallSegment,
} from '@axe/domain/tabletop/los/segments';

describe('los/segments', () => {
  describe('rectangleSegments', () => {
    it('returns the four sides of an unturned rectangle', () => {
      const segments = rectangleSegments(0, 0, 100, 100, 0);
      expect(segments).toHaveLength(4);
      expect(segments[0]).toEqual({ x1: 0, y1: 0, x2: 100, y2: 0 });
      expect(segments[2]).toEqual({ x1: 100, y1: 100, x2: 0, y2: 100 });
    });

    it('swings the corners about the centre as it turns', () => {
      const segments = rectangleSegments(0, 0, 100, 20, 90);
      const xs = segments.map((s) => s.x1);
      const ys = segments.map((s) => s.y1);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(20);
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(100);
    });
  });

  describe('perimeterSegments', () => {
    it('returns the four sides of the table', () => {
      expect(perimeterSegments(1000, 800)).toHaveLength(4);
    });
  });

  describe('segmentsCross', () => {
    it('is true for two segments that cross', () => {
      expect(segmentsCross(0, 0, 100, 0, 50, -50, 50, 50)).toBe(true);
    });
    it('is false for two that do not', () => {
      expect(segmentsCross(0, 0, 100, 0, 0, 50, 100, 50)).toBe(false);
    });
    it('is false where one only touches the end of the other', () => {
      expect(segmentsCross(0, 0, 100, 0, 50, 0, 50, 50)).toBe(false);
    });
  });

  describe('segmentClear', () => {
    const wall = [{ x1: 50, y1: -50, x2: 50, y2: 50 }];
    it('is blocked by a wall between them', () => {
      expect(segmentClear(0, 0, 100, 0, wall)).toBe(false);
    });
    it('passes where no wall stands between', () => {
      expect(segmentClear(0, 0, 0, 100, wall)).toBe(true);
    });
    it('always passes with no walls at all', () => {
      expect(segmentClear(0, 0, 100, 0, [])).toBe(true);
    });
  });
});

describe('segmentsAbove()', () => {
  const low = { x1: 0, y1: 0, x2: 10, y2: 0, heightPx: 50 };
  const high = { x1: 0, y1: 10, x2: 10, y2: 10, heightPx: 300 };
  const edgeOfTable = { x1: 0, y1: 20, x2: 10, y2: 20 };

  it('leaves everything standing for an eye on the ground', () => {
    expect(segmentsAbove([low, high, edgeOfTable], 0)).toHaveLength(3);
  });

  it('drops what the eye has climbed above', () => {
    expect(segmentsAbove([low, high, edgeOfTable], 100)).toEqual([high, edgeOfTable]);
  });

  it('keeps what the eye is level with, an eye at the top of a wall seeing none of the far side', () => {
    expect(segmentsAbove([low], 50)).toEqual([low]);
  });

  it('never drops the edge of the table, whose height nobody has said', () => {
    expect(segmentsAbove([edgeOfTable], 100_000)).toEqual([edgeOfTable]);
  });

  it('hands the same answer back rather than working the list through again', () => {
    const list = [low, high, edgeOfTable];

    expect(segmentsAbove(list, 100)).toBe(segmentsAbove(list, 100));
  });

  it('keeps an answer per height, and per list', () => {
    const list = [low, high, edgeOfTable];
    const other = [low, high, edgeOfTable];

    expect(segmentsAbove(list, 100)).toEqual([high, edgeOfTable]);
    expect(segmentsAbove(list, 400)).toEqual([edgeOfTable]);
    expect(segmentsAbove(other, 100)).not.toBe(segmentsAbove(list, 100));
    expect(segmentsAbove(other, 100)).toEqual(segmentsAbove(list, 100));
  });
});

describe('segmentBlocks()', () => {
  const wall = { x1: 50, y1: -50, x2: 50, y2: 50, heightPx: 100 };
  const bridge = { ...wall, basePx: 100, heightPx: 150 };
  const edgeOfTable = { x1: 50, y1: -50, x2: 50, y2: 50 };

  it('stops a look that passes below the top of a wall', () => {
    expect(segmentBlocks(0, 0, 0, 100, 0, 0, wall)).toBe(true);
  });

  it('lets a look pass over the top of a wall', () => {
    expect(segmentBlocks(0, 0, 200, 100, 0, 200, wall)).toBe(false);
  });

  it('lets a look pass under something that hangs in the air', () => {
    expect(segmentBlocks(0, 0, 0, 100, 0, 0, bridge)).toBe(false);
  });

  it('lets a look pass over something that hangs in the air', () => {
    expect(segmentBlocks(0, 0, 200, 100, 0, 200, bridge)).toBe(false);
  });

  it('stops a look that runs through what hangs in the air', () => {
    expect(segmentBlocks(0, 0, 120, 100, 0, 120, bridge)).toBe(true);
  });

  it('takes the height the look has risen to where it passes, not where it began', () => {
    expect(segmentBlocks(0, 0, 0, 100, 0, 300, bridge)).toBe(true);
    expect(segmentBlocks(0, 0, 0, 100, 0, 100, bridge)).toBe(false);
  });

  it('stops anything at any height where nobody has said how tall it is', () => {
    expect(segmentBlocks(0, 0, 10_000, 100, 0, 10_000, edgeOfTable)).toBe(true);
  });

  it('reaches the ground where nobody has said where it begins', () => {
    expect(segmentBlocks(0, 0, 1, 100, 0, 1, wall)).toBe(true);
  });

  it('is not in the way of a look that misses it', () => {
    expect(segmentBlocks(0, 0, 0, 0, 100, 0, bridge)).toBe(false);
  });
});

describe('segmentsAbove() with something that hangs in the air', () => {
  const bridge = { x1: 0, y1: 0, x2: 10, y2: 0, basePx: 100, heightPx: 150 };
  const onTheFloor = { x1: 0, y1: 10, x2: 10, y2: 10, basePx: 0, heightPx: 150 };

  it('keeps what hangs in the air even for an eye above it', () => {
    expect(segmentsAbove([bridge], 400)).toEqual([bridge]);
  });

  it('drops what stands on the floor as before, a bottom of zero being no bottom at all', () => {
    expect(segmentsAbove([onTheFloor], 400)).toEqual([]);
  });
});

describe('segmentClearBetween() through the corners of walls', () => {
  /** Stones a cell across, at the given columns and rows of a board of fifty-pixel cells. */
  const stones = (cells: readonly (readonly [number, number])[], heightPx?: number): TallSegment[] =>
    cells.flatMap(([col, row]) =>
      rectangleSegments(col * 50, row * 50, 50, 50, 0).map((edge) => ({ ...edge, heightPx }))
    );
  /** Whether the middle of one cell is seen from the middle of another, both at the same height. */
  const sees = (
    from: readonly [number, number],
    to: readonly [number, number],
    walls: readonly TallSegment[],
    z = 25
  ) => segmentClearBetween(from[0] * 50 + 25, from[1] * 50 + 25, z, to[0] * 50 + 25, to[1] * 50 + 25, z, walls);

  const row = stones([
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 2],
    [4, 2],
  ]);

  it('does not slip through the joints of a wall at forty-five degrees', () => {
    expect(sees([1, 1], [3, 3], row)).toBe(false);
    expect(sees([3, 1], [1, 3], row)).toBe(false);
    expect(sees([1, 3], [3, 1], row)).toBe(false);
  });

  it('does not slip through a joint it meets square on', () => {
    expect(segmentClearBetween(100, 25, 25, 100, 225, 25, row)).toBe(false);
  });

  it('does not run from corner to corner through the inside of one stone', () => {
    expect(sees([1, 1], [3, 3], stones([[2, 2]]))).toBe(false);
  });

  it('does not slip between two stones that meet corner to corner', () => {
    const pair = stones([
      [1, 1],
      [2, 2],
    ]);
    expect(sees([2, 1], [1, 2], pair)).toBe(false);
  });

  it('does not slip down the seam of a wall two stones thick', () => {
    const seam = [...rectangleSegments(0, 100, 50, 300, 0), ...rectangleSegments(50, 150, 50, 100, 0)];
    expect(segmentClearBetween(50, 25, 25, 50, 475, 25, seam)).toBe(false);
  });

  it('goes by the corner of a stone it only brushes', () => {
    expect(sees([1, 1], [2, 2], stones([[2, 1]]))).toBe(true);
    expect(sees([0, 0], [3, 3], stones([[2, 1]]))).toBe(true);
  });

  it('goes through a doorway from corner to corner', () => {
    const doorway = stones([
      [0, 2],
      [1, 2],
      [3, 2],
      [4, 2],
    ]);
    expect(sees([1, 1], [3, 3], doorway)).toBe(true);
    expect(sees([3, 1], [1, 3], doorway)).toBe(true);
  });

  it('runs along the face of a wall', () => {
    expect(segmentClearBetween(0, 100, 25, 250, 100, 25, row)).toBe(true);
  });

  it('is not held back by the corner it starts from or ends at', () => {
    expect(segmentClearBetween(100, 100, 25, 150, 25, 25, row)).toBe(true);
    expect(segmentClearBetween(150, 25, 25, 100, 100, 25, row)).toBe(true);
  });

  it('passes over a joint it looks down on, and under one that hangs above it', () => {
    const low = row.map((edge) => ({ ...edge, heightPx: 20 }));
    const high = row.map((edge) => ({ ...edge, basePx: 60, heightPx: 100 }));
    expect(sees([1, 1], [3, 3], low)).toBe(true);
    expect(sees([1, 1], [3, 3], high)).toBe(true);
    expect(sees([1, 1], [3, 3], high, 80)).toBe(false);
  });

  it('holds for stones turned on the board, whose corners are only as near each other as the sums come', () => {
    const turned = (degrees: number) => {
      const spin = (degrees * Math.PI) / 180;
      const at = (x: number, y: number) => ({
        x: 333.3 + x * Math.cos(spin) - y * Math.sin(spin),
        y: 271.7 + x * Math.sin(spin) + y * Math.cos(spin),
      });
      const walls = [-100, -50, 0, 50].flatMap((x) => {
        const middle = at(x + 25, 25);
        return rectangleSegments(middle.x - 25, middle.y - 25, 50, 50, degrees);
      });
      const eye = at(0, -75);
      const mark = at(0, 125);
      return segmentClearBetween(eye.x, eye.y, 0, mark.x, mark.y, 0, walls);
    };
    for (let degrees = 1; degrees < 360; degrees++) expect(turned(degrees)).toBe(false);
  });

  it('sees nothing in the way of a look that goes nowhere', () => {
    expect(segmentClearBetween(100, 100, 0, 100, 100, 0, row)).toBe(true);
  });
});
