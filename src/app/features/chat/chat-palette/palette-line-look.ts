/** The classes a line of a palette is drawn with: the button it is pressed by, the two parts of what it says and its mark. */
export interface PaletteLineClasses {
  readonly line: string;
  readonly name: string;
  readonly formula: string;
  /** The mark at the end of the line, which is no higher than the line. */
  readonly mark: string;
}

/** The least height of a line, lower for words of the reader's own smaller than usual (`PaletteWordsDirective`). */
const LINE = 'min-h-[calc(--spacing(6.75)*var(--palette-row,1))] py-0.75';
const LINE_IN_STRIP = 'min-h-[calc(--spacing(6)*var(--palette-row,1))] py-0.5';
const NAMED = 'text-[13px]/normal pointer-coarse:min-h-11 pointer-coarse:text-[14px]';
/** As close together as the text of the palette stands while it is written; a finger still gets 32px. */
const DENSE =
  'touch-close min-h-[calc(--spacing(4.75)*var(--palette-row,1))] py-0 text-[13px]/[1.46] pointer-coarse:min-h-8 pointer-coarse:py-1.5 pointer-coarse:text-[14px]';
const CUT_SHORT = 'overflow-hidden text-ellipsis whitespace-pre';

/**
 * How a line is drawn by how the reader has lines listed (see `PaletteLookService`), in a strip or down a
 * list, the same in the list and among what a search found. On one row, the name has the room its command
 * leaves, and two fifths of the row whatever its command takes.
 */
export function paletteLineClasses(
  look: { readonly dense: boolean; readonly wraps: boolean },
  inStrip: boolean
): PaletteLineClasses {
  if (look.dense) {
    const line = look.wraps ? 'block wrap-anywhere whitespace-pre-wrap' : `block ${CUT_SHORT}`;
    return { line: `${DENSE} ${line}`, name: '', formula: '', mark: 'touch-close leading-none' };
  }
  const line = `${inStrip ? LINE_IN_STRIP : LINE} ${NAMED}`;
  if (look.wraps) {
    return {
      line: `${line} block wrap-anywhere whitespace-pre-wrap`,
      name: '',
      formula: 'float-right pt-px pl-2 text-right',
      mark: '',
    };
  }
  return {
    line: `${line} flex items-baseline gap-2`,
    name: `min-w-2/5 shrink-999 grow basis-auto ${CUT_SHORT}`,
    formula: `min-w-0 shrink ${CUT_SHORT}`,
    mark: '',
  };
}
