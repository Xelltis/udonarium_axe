import { isPieceSetting } from '@axe/domain/character/piece-setting';
import { DataElement, DataElementFieldType } from '@axe/domain/data/data-element';

/** One number on a character's sheet that a bet may be staked out of. */
export interface StakeableItem {
  readonly element: DataElement;
  /** What the item holds now: the amount left of a resource, the number of a plain field. */
  readonly value: number;
  /** The most the item may hold, for a resource with a maximum; null where there is none. */
  readonly upperBound: number | null;
}

const WHOLE_NUMBER = /^\s*-?\d+\s*$/;

/** A whole number written as one, or null for anything else. */
function wholeNumberOf(held: unknown): number | null {
  if (typeof held === 'number') return Number.isInteger(held) ? held : null;
  if (typeof held !== 'string' || !WHOLE_NUMBER.test(held)) return null;
  return Number(held);
}

/**
 * What an item may be staked as, or null where it holds no whole number of its own: a resource by the
 * amount it has left, under its maximum, and a plain field by its number. A field worked out from
 * others, a tick box and a choice are no stake, being no amount anyone holds, and nor are the numbers
 * a sheet keeps of the piece itself, as where its portrait stands.
 */
export function stakeableItemOf(element: DataElement): StakeableItem | null {
  if (element.children.length > 0 || isPieceSetting(element)) return null;
  if (element.isNumberResource) {
    const value = wholeNumberOf(element.currentValue);
    if (value === null) return null;
    const max = element.effectiveMax ?? wholeNumberOf(element.value);
    return { element, value, upperBound: max };
  }
  const type = element.fieldType;
  if (type !== DataElementFieldType.NUMBER && type !== DataElementFieldType.TEXT) return null;
  const value = wholeNumberOf(element.value);
  return value === null ? null : { element, value, upperBound: null };
}

/** The items on a sheet that may be staked, in the order the sheet shows them. */
export function stakeableItemsOf(sheet: DataElement | null): StakeableItem[] {
  if (!sheet) return [];
  const found: StakeableItem[] = [];
  const walk = (node: DataElement) => {
    for (const child of node.children) {
      if (child.children.length > 0) walk(child);
      else {
        const item = stakeableItemOf(child);
        if (item) found.push(item);
      }
    }
  };
  walk(sheet);
  return found;
}
