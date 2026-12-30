import type { PaletteTabWidth } from '@axe/domain/chat/palette-look';

/**
 * How wide a tab or a heading of a palette is drawn beside the others: as wide as its name, or all alike with
 * room for some four, six or nine letters. The width goes by the size of the words, so that as much of a name
 * is read whichever size they are, and they are of one size whatever is drawn so and whatever it is pressed with.
 */
const TAB_WIDTHS: Readonly<Record<PaletteTabWidth, string>> = {
  auto: '',
  small: 'w-[calc(12px+53px*var(--axe-words))]',
  medium: 'w-[calc(12px+86px*var(--axe-words))]',
  large: 'w-[calc(12px+122px*var(--axe-words))]',
};

/** The classes of a tab or a heading by how wide this reader has them. */
export function paletteTabWidthClass(width: PaletteTabWidth): string {
  return width === 'auto' ? '' : `${TAB_WIDTHS[width]} shrink-0 truncate px-1.5! text-center text-[12.5px]!`;
}

/**
 * How wide the name of a piece is drawn beside the others: with room for its picture and some four, six or
 * ten letters. A finger has the mark that puts the palette away beside the name at all times, which takes
 * room of its own.
 */
const PIECE_WIDTHS: Readonly<Record<PaletteTabWidth, string>> = {
  auto: 'max-w-60',
  small: 'w-[calc(var(--piece-room)+54px*var(--axe-words))]',
  medium: 'w-[calc(var(--piece-room)+81px*var(--axe-words))]',
  large: 'w-[calc(var(--piece-room)+138px*var(--axe-words))]',
};

/** The classes of the name of a piece by how wide this reader has them. */
export function palettePieceWidthClass(width: PaletteTabWidth): string {
  return width === 'auto'
    ? PIECE_WIDTHS.auto
    : `[--piece-room:32px] pointer-coarse:[--piece-room:64px] ${PIECE_WIDTHS[width]}`;
}
