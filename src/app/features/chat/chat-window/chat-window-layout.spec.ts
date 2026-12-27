import {
  type ChatWindowRoom,
  LOG_BESIDE_KEPT_PX,
  palettePlaceOf,
  paletteWidthBeside,
} from '@axe/features/chat/chat-window/chat-window-layout';

describe('palettePlaceOf', () => {
  const room = (overrides: Partial<ChatWindowRoom> = {}): ChatWindowRoom => ({
    width: 990,
    docked: null,
    compact: false,
    ...overrides,
  });

  it('puts the palettes beside the log of a floating window with the width for both, or not measured yet', () => {
    expect(palettePlaceOf(room())).toBe('beside');
    expect(palettePlaceOf(room({ width: 0 }))).toBe('beside');
  });

  it('stacks them under the log where there is the width for one, as on a phone but on its side', () => {
    expect(palettePlaceOf(room({ width: 502 }))).toBe('stacked');
    expect(palettePlaceOf(room({ width: 390, compact: true }))).toBe('stacked');
    expect(palettePlaceOf(room({ width: 0, compact: true }))).toBe('stacked');
    expect(palettePlaceOf(room({ width: 844, compact: true }))).toBe('beside');
  });

  it('gives them nothing of a chat docked at the side, however wide its column, nor of a narrow band', () => {
    expect(palettePlaceOf(room({ width: 320, docked: 'column' }))).toBe('under');
    expect(palettePlaceOf(room({ width: 900, docked: 'column' }))).toBe('under');
    expect(palettePlaceOf(room({ width: 500, docked: 'band' }))).toBe('under');
  });

  it('parts a band wide enough for them', () => {
    expect(palettePlaceOf(room({ width: 1240, docked: 'band' }))).toBe('own');
  });
});

describe('paletteWidthBeside', () => {
  it('is as wide as asked while the log keeps what is its own', () => {
    expect(paletteWidthBeside(340, 990)).toBe(340);
    expect(990 - 8 - paletteWidthBeside(900, 990)).toBe(LOG_BESIDE_KEPT_PX);
    expect(paletteWidthBeside(80, 990)).toBe(280);
  });

  it('gives way before the log does as the window is drawn narrower, down to the least it can be read at', () => {
    expect(paletteWidthBeside(340, 720)).toBe(312);
    for (const room of [588, 630, 688]) expect(paletteWidthBeside(340, room)).toBe(280);
  });
});
