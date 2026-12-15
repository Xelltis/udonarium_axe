import { markFitsInside } from '@axe/domain/tabletop/board-switch/mark-on-face';

describe('whether a mark fits on a face as the screen draws it', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 60 },
    { x: 0, y: 60 },
  ];

  it('fits a mark wholly inside the face with room to spare, whichever way round its corners run', () => {
    expect(markFitsInside(square, { x: 50, y: 30 }, 80, 22)).toBe(true);
    expect(markFitsInside([...square].reverse(), { x: 50, y: 30 }, 80, 22)).toBe(true);
  });

  it('turns away a mark that would reach the edge, or past it', () => {
    expect(markFitsInside(square, { x: 50, y: 30 }, 100, 22)).toBe(false);
    expect(markFitsInside(square, { x: 50, y: 30 }, 80, 60)).toBe(false);
    expect(markFitsInside(square, { x: 60, y: 30 }, 80, 22)).toBe(false);
    expect(markFitsInside(square, { x: 50, y: 30 }, 94, 54, 0)).toBe(true);
  });

  it('keeps to the face as slanted as the screen draws it, not to the box round it', () => {
    const slanted = [
      { x: 0, y: 0 },
      { x: 100, y: 40 },
      { x: 100, y: 100 },
      { x: 0, y: 60 },
    ];

    expect(markFitsInside(slanted, { x: 50, y: 50 }, 40, 22)).toBe(true);
    expect(markFitsInside(slanted, { x: 50, y: 50 }, 90, 22)).toBe(false);
  });

  it('has no room on a face drawn edge on, or with too few corners to go round anything', () => {
    const edgeOn = [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ];

    expect(markFitsInside(edgeOn, { x: 50, y: 50 }, 0, 0, 0)).toBe(false);
    expect(markFitsInside(square.slice(0, 2), { x: 50, y: 0 }, 0, 0, 0)).toBe(false);
  });
});
