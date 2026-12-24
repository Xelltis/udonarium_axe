/**
 * How well those who carry something magic know what it is. That goes into the name it is written down by in a pouch and
 * on whoever wears it: before what it goes by stands a mark where nobody knows what it is, and another where they take it
 * for what it is not. Whatever does not ask for either finds nothing under such a name, so that nothing is told or done
 * of what nobody knows.
 */

/** What stands before what something goes by whose owner knows only that it is magic. */
const UNKNOWN = '?';
/** What stands before what something goes by whose owner knows it but for the curse on it, or for something else. */
const MISTAKEN = '~';

/** What something nobody knows is written down by. */
export function asUnknown(name: string): string {
  return `${UNKNOWN}${trueName(name)}`;
}

/** What something taken for another, or whose curse nobody knows of, is written down by. */
export function asMistaken(name: string): string {
  return `${MISTAKEN}${trueName(name)}`;
}

/** Whether something is written down as nobody knowing what it is. */
export function isUnknown(name: string): boolean {
  return name.startsWith(UNKNOWN);
}

/** Whether something is written down as taken for what it is not, or as cursed with nobody knowing. */
export function isMistaken(name: string): boolean {
  return name.startsWith(MISTAKEN);
}

/** What something goes by, however well it is known. */
export function trueName(name: string): string {
  return isUnknown(name) || isMistaken(name) ? name.slice(1) : name;
}

/** What something out of a pouch is written down by there, for what is done with it. */
export function pouchNameOf({ name, unknown }: { readonly name: string; readonly unknown?: true }): string {
  return unknown ? asUnknown(name) : name;
}
