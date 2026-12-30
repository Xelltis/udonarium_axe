/** What the menu of a window of palettes offers besides how the palettes look. */
export interface PaletteMenuEntry {
  /** What it does, in the reader's language. */
  readonly name: string;
  /** The Material icon it is drawn by where there is no menu to list it in. */
  readonly icon: string;
  readonly act: () => void;
}
