import { PALETTE_TAB_WIDTHS } from '@axe/domain/chat/palette-look';
import { palettePieceWidthClass, paletteTabWidthClass } from '@axe/features/chat/chat-palette/palette-tab-width';

describe('how wide the names of a palette are drawn', () => {
  /** The room for a name, in letters as wide as they are high at the usual size, the padding or the picture left out. */
  const letters = (classes: string) => Math.floor(Number(/\+(\d+)px\*var\(--axe-words\)/.exec(classes)![1]) / 13);

  it('goes by the name alone until a width is set, and is then one width whatever the name', () => {
    expect(paletteTabWidthClass('auto')).toBe('');
    expect(palettePieceWidthClass('auto')).not.toContain('w-[');
    for (const width of PALETTE_TAB_WIDTHS.filter((one) => one !== 'auto')) {
      expect(paletteTabWidthClass(width)).toMatch(/\bw-\[calc.*shrink-0 truncate.*text-\[12\.5px\]!/);
      expect(palettePieceWidthClass(width)).toMatch(/\bw-\[calc/);
    }
  });

  it('has room for a name of four letters at the least of them, and for more at each of the others', () => {
    expect(['small', 'medium', 'large'].map((width) => letters(paletteTabWidthClass(width as 'small')))).toEqual([
      4, 6, 9,
    ]);
    expect(['small', 'medium', 'large'].map((width) => letters(palettePieceWidthClass(width as 'small')))).toEqual([
      4, 6, 10,
    ]);
  });
});
