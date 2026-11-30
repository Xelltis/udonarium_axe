/**
 * A place on the screen that can be lit to show where something is kept: an entry of a menu, a
 * button of a bar, a tile of a dock.
 */
export interface SpotlitPlace {
  /** The menu, bar or dock it is on, by the name that part of the screen answers to. */
  readonly surface: string;
  /** What is lit there, as that part of the screen names it. */
  readonly item: string;
  /** The small menu to open first, for an item kept inside one; null for one that is in plain sight. */
  readonly group: string | null;
}

/**
 * What an element is marked with so that the light finds it: the part of the screen it is on, and
 * what it is there. The part of the screen alone marks the element lit in place of an item that is
 * not drawn just now.
 */
export function spotKeyOf(surface: string, item?: string): string {
  return item === undefined ? surface : `${surface}:${item}`;
}
