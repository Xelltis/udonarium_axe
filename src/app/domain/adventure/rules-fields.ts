import type { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementAttribute } from '@axe/domain/data/data-element';

/**
 * The items of a sheet the rules read and write as a fight goes on: `initiative` is what is added to the
 * roll for who acts first, and `order` what that roll came to, which the round of the room goes by.
 */
export const RULES_FIELDS = ['hp', 'ac', 'initiative', 'speed', 'order'] as const;
export type RulesField = (typeof RULES_FIELDS)[number];

/**
 * The item of a piece's sheet the rules read for one of their numbers, or null where it has none.
 *
 * It is found by a mark on the item rather than by its name, so that a sheet written by a seat in one
 * language is read by a seat in another, and one whose items were renamed is read as before.
 */
export function rulesFieldOf(piece: Pick<GameCharacter, 'detailDataElement'>, field: RulesField): DataElement | null {
  const root = piece.detailDataElement;
  return root ? markedBelow(root, field) : null;
}

/** Marks the item of a sheet the rules are to read for one of their numbers. */
export function markRulesField(element: DataElement, field: RulesField): void {
  element.setAttribute(DataElementAttribute.RULES_FIELD, field);
}

/** What marks a section of a sheet as written out from the rules, to be written anew when they say otherwise. */
const WRITTEN_BY_RULES = 'section';

/** Marks a section of a sheet as one written out from the rules. */
export function markRulesSection(section: DataElement): void {
  section.setAttribute(DataElementAttribute.RULES_FIELD, WRITTEN_BY_RULES);
}

/** The sections of a piece's sheet written out from the rules, by their marks. */
export function rulesSectionsOf(piece: Pick<GameCharacter, 'detailDataElement'>): DataElement[] {
  return (piece.detailDataElement?.children ?? []).filter(
    (child): child is DataElement =>
      child instanceof DataElement && child.getAttribute(DataElementAttribute.RULES_FIELD) === WRITTEN_BY_RULES
  );
}

function markedBelow(root: DataElement, field: RulesField): DataElement | null {
  for (const child of root.children) {
    if (!(child instanceof DataElement)) continue;
    if (child.getAttribute(DataElementAttribute.RULES_FIELD) === field) return child;
    const found = markedBelow(child, field);
    if (found) return found;
  }
  return null;
}
