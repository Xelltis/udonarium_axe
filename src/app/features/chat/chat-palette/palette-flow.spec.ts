import { paletteColumnPx, paletteLineRoom } from '@axe/features/chat/chat-palette/palette-flow';

describe('paletteColumnPx()', () => {
  const strip = { width: 954, height: 245 };
  const across = (lines: number, room = strip) => Math.floor(room.width / paletteColumnPx(lines, room));

  it('has as many columns as a palette of many lines needs, none narrower than a name and its command', () => {
    expect(across(36)).toBe(4);
    expect(paletteColumnPx(400, strip)).toBe(220);
  });

  it('has all the columns it counts on fit, however many lines there are', () => {
    for (let lines = 1; lines <= 60; lines++) {
      for (const width of [479.6, 700, 954, 1433]) {
        const measured = { width: Math.round(width), height: 246 };
        const wide = paletteColumnPx(lines, measured);
        const wanted = Math.ceil((lines * 1.3) / Math.floor(measured.height / 24));
        expect(Math.floor(width / wide), `${lines} lines in ${width}px`).toBeGreaterThanOrEqual(
          Math.min(wanted, Math.floor(width / 220))
        );
      }
    }
  });

  it('has wider ones for a few lines, but none so wide that a line is lost across it', () => {
    expect(across(6)).toBe(3);
    expect(paletteColumnPx(6, strip)).toBe(300);
    expect(paletteColumnPx(6, { width: 0, height: 0 })).toBe(220);
  });

  it('has wider ones for lines kept to one row, which show more of them, and still has all of them fit', () => {
    const oneRow = paletteLineRoom({ dense: true, wraps: false });
    expect(paletteColumnPx(10, strip, oneRow)).toBe(640);
    expect(paletteColumnPx(20, strip, oneRow)).toBe(476);
    expect(paletteColumnPx(400, strip, oneRow)).toBe(220);
    expect(paletteLineRoom({ dense: true, wraps: true }).most).toBe(300);
  });

  it('has more columns for larger words, which stand on fewer lines to a column', () => {
    const lines = (dense: boolean, words: number) => paletteLineRoom({ dense, wraps: false }, words).line;
    expect([lines(false, 0.9), lines(false, 1), lines(false, 1.3)]).toEqual([24, 24, 29.35]);
    expect([lines(true, 0.9), lines(true, 1), lines(true, 1.3)]).toEqual([19, 19, 24.7]);
  });

  it('has more lines to a column for words of the reader’s own smaller than usual', () => {
    const line = (dense: boolean) => paletteLineRoom({ dense, wraps: false }, 0.8, 0.8).line;
    expect(line(false)).toBeCloseTo(19.6);
    expect(line(true)).toBeCloseTo(15.2);
  });
});
