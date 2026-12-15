import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { findReferencedElement } from '@axe/domain/data/element-reference';
import { sheetAmountOf } from '@axe/domain/tabletop/move/move-cells';

/** A number a piece's sheet holds under a name, and the item holding it, to take some of it away. */
export interface SwitchSheetValue {
  readonly element: DataElement;
  readonly amount: number;
}

/**
 * The number a piece's sheet holds under a name, read as a reference in a chat palette finds its
 * item, the room's aliases counted: a resource by what it has now. Null where the sheet has no such
 * item, or one holding no number.
 */
export function switchSheetValueOf(character: GameCharacter, name: string): SwitchSheetValue | null {
  const root = character.rootDataElement;
  const called = name.trim();
  if (!root || called.length < 1) return null;
  const element = findReferencedElement(root, called);
  const amount = element ? sheetAmountOf(element) : null;
  return element && amount !== null ? { element, amount } : null;
}
