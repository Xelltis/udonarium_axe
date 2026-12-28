/** A portrait as it is chosen by: where it stands in the whole list, its name and picture, and the folder it is in. */
export interface PortraitChoice {
  readonly index: number;
  readonly name: string;
  readonly url: string;
  /** The folder it is in; empty for one in none. */
  readonly folder: string;
}

/** A character's portraits as every screen one is chosen on reads them. */
export interface PortraitShelf {
  readonly choices: readonly PortraitChoice[];
  /** The names of the folders, in their order; none for a character that has had none made. */
  readonly folders: readonly string[];
  /** The folder in use, whose portraits alone are stepped through; empty for all of them. */
  readonly folder: string;
}

/** The shelf of a speaker with no portraits. */
export const EMPTY_PORTRAIT_SHELF: PortraitShelf = { choices: [], folders: [], folder: '' };

/** The portraits of a folder of the shelf, in order; all of them for the empty name. */
export function choicesIn(shelf: PortraitShelf, folder: string): readonly PortraitChoice[] {
  return folder === '' ? shelf.choices : shelf.choices.filter((choice) => choice.folder === folder);
}

/**
 * The portrait a step along the ones in use comes to from the one chosen, by where it stands in the
 * whole list; null past either end. From one outside the folder in use a step comes to the nearest in it.
 */
export function steppedPortrait(shelf: PortraitShelf, from: number, direction: number): number | null {
  const places = choicesIn(shelf, shelf.folder).map(({ index }) => index);
  if (direction > 0) return places.find((place) => place > from) ?? null;
  return places.filter((place) => place < from).at(-1) ?? null;
}

/** What a portrait is called on a strip beside its picture: its name, or its place in the whole list. */
export function portraitLabelOf(shelf: PortraitShelf, index: number): string {
  const name = shelf.choices[index]?.name ?? '';
  return name.length > 0 ? name : `${index + 1}/${shelf.choices.length}`;
}
