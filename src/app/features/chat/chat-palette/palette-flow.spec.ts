import { paletteColumnPx } from '@axe/features/chat/chat-palette/palette-flow';

describe('paletteColumnPx()', () => {
  const strip = { width: 954, height: 245 };
  const across = (lines: number, room = strip) => Math.floor(room.width / paletteColumnPx(lines, room));

  it('has as many columns as a palette of many lines needs, none narrower than a name and its command', () => {
    expect(across(36)).toBe(4);
    expect(paletteColumnPx(400, strip)).toBe(220);
  });

  it('has wider ones for a few lines, but none so wide that a line is lost across it', () => {
    expect(across(6)).toBe(3);
    expect(paletteColumnPx(6, strip)).toBe(300);
    expect(paletteColumnPx(6, { width: 0, height: 0 })).toBe(220);
  });
});
