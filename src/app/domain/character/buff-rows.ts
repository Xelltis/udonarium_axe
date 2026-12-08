import { DataElementType } from '@axe/domain/data/data-element-type';

/**
 * How a piece's buffs are found in its `buff` element: the rules every reader of them shares, the
 * room's buffs and a recording's alike, so a buff the table finds on a piece is the one a recording of
 * it finds. Nothing here loads the synchronised objects, so a recording drawn away from the page reads
 * by them too.
 */

/** An element of a piece's data as the buffs are read from it, as the room holds it or as a recording does. */
export interface BuffTreeNode<T extends BuffTreeNode<T>> {
  readonly name?: unknown;
  readonly type?: unknown;
  readonly children: readonly T[];
}

/** Whether an element is one buff rather than something buffs are kept in: a resource that holds nothing. */
export function isBuffRow<T extends BuffTreeNode<T>>(element: T): boolean {
  return element.type === DataElementType.NUMBER_RESOURCE && element.children.length < 1;
}

/** The element the buffs are kept in: the first thing in the buff element that is not a buff itself. */
export function buffHolderIn<T extends BuffTreeNode<T>>(buffs: T | null): T | null {
  return buffs?.children.find((child) => !isBuffRow(child)) ?? null;
}

/**
 * The buff that goes by a name: the first element of that name anywhere in what the buffs are kept
 * in, each element looked into before the next, and else one of the buffs left beside that, which an
 * older buff panel put there. Null where the piece has none.
 */
export function buffRowNamed<T extends BuffTreeNode<T>>(buffs: T | null, name: string): T | null {
  const holder = buffHolderIn(buffs);
  const held = holder ? firstElementNamed(holder.children, name) : null;
  return held ?? buffs?.children.find((child) => isBuffRow(child) && child.name === name) ?? null;
}

/**
 * The first element of a name among some elements and all they hold, each looked into before the
 * next, in the order the room finds one (`DataElement.getFirstElementByName`): how a piece's `buff`
 * element is found in its data, and a buff in what the buffs are kept in.
 */
export function firstElementNamed<T extends BuffTreeNode<T>>(elements: readonly T[], name: string): T | null {
  for (const element of elements) {
    if (element.name === name) return element;
    const within = firstElementNamed(element.children, name);
    if (within) return within;
  }
  return null;
}
