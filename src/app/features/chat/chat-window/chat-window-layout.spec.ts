import {
  type ChatWindowRoom,
  palettePlaceOf,
  paletteWidthBeside,
} from '@axe/features/chat/chat-window/chat-window-layout';

describe('palettePlaceOf', () => {
  const room = (overrides: Partial<ChatWindowRoom> = {}): ChatWindowRoom => ({
    width: 642,
    height: 414,
    docked: null,
    low: false,
    compact: false,
    ...overrides,
  });

  it('puts the palettes beside the log in a window as large as it opens, or not measured yet', () => {
    expect(palettePlaceOf(room())).toBe('beside');
    expect(palettePlaceOf(room({ width: 0, height: 0 }))).toBe('beside');
  });

  it('has them take turns with the log where there is room for one', () => {
    expect(palettePlaceOf(room({ width: 382 }))).toBe('swapped');
    expect(palettePlaceOf(room({ width: 900, compact: true }))).toBe('swapped');
    expect(palettePlaceOf(room({ width: 1000, height: 220, low: true }))).toBe('swapped');
    expect(palettePlaceOf(room({ width: 500, docked: 'band' }))).toBe('swapped');
    expect(palettePlaceOf(room({ width: 320, height: 300, docked: 'column' }))).toBe('swapped');
  });

  it('stacks them under the log in a column, and parts a band for them', () => {
    expect(palettePlaceOf(room({ width: 320, height: 780, docked: 'column' }))).toBe('stacked');
    expect(palettePlaceOf(room({ width: 1240, height: 300, docked: 'band' }))).toBe('own');
  });
});

describe('paletteWidthBeside', () => {
  it('is as wide as asked while the log keeps its least', () => {
    expect(paletteWidthBeside(264, 642)).toBe(264);
    expect(paletteWidthBeside(600, 642)).toBe(342);
    expect(paletteWidthBeside(80, 642)).toBe(200);
  });
});
