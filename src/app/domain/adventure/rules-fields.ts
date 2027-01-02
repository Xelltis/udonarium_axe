import { ObjectStore } from '@axe/core/sync/object-store';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementAttribute } from '@axe/domain/data/data-element';
import type { Ability } from '@axe/domain/rules5e/rules-data';

/**
 * The items of a sheet the rules read and write as a fight goes on: `initiative` is what is added to the
 * roll for who acts first, and `order` what that roll came to, which the round of the room goes by.
 */
export const RULES_FIELDS = ['hp', 'ac', 'initiative', 'speed', 'order'] as const;

/** An item of a sheet the rules read: those above, and the rest of what a character of somebody's own is read for. */
export type RulesField = (typeof RULES_FIELDS)[number] | 'level' | 'stealth' | `score:${Ability}` | `save:${Ability}`;

/**
 * The item of a piece's sheet the rules read for one of their numbers, or null where it has none.
 *
 * It is found by a mark on the item rather than by its name, so that a sheet written by a seat in one
 * language is read by a seat in another, and one whose items were renamed is read as before.
 */
export function rulesFieldOf(piece: Pick<GameCharacter, 'detailDataElement'>, field: RulesField): DataElement | null {
  return rulesFieldsOf(piece).get(field) ?? null;
}

/** What was found on a sheet, by the root of it, and how many changes there had been to any sheet by then. */
const known = new WeakMap<
  DataElement,
  { readonly changes: number; readonly found: ReadonlyMap<RulesField, DataElement> }
>();

/**
 * Every item of a piece's sheet the rules read, by what for: the first of them where several are marked for one. A sheet
 * is looked through again only once something on any sheet has changed, as every piece of a floor is read with each step.
 */
export function rulesFieldsOf(piece: Pick<GameCharacter, 'detailDataElement'>): ReadonlyMap<RulesField, DataElement> {
  const sheet = piece.detailDataElement;
  if (!sheet) return new Map();
  const changes = ObjectStore.instance.changesOf(DataElement.aliasName);
  const before = known.get(sheet);
  if (before && before.changes === changes) return before.found;
  const found = fieldsUnder(sheet);
  known.set(sheet, { changes, found });
  return found;
}

function fieldsUnder(sheet: DataElement): ReadonlyMap<RulesField, DataElement> {
  const found = new Map<RulesField, DataElement>();
  const look = (root: DataElement): void => {
    for (const child of root.children) {
      if (!(child instanceof DataElement)) continue;
      for (const field of marksOn(child)) if (!found.has(field)) found.set(field, child);
      look(child);
    }
  };
  look(sheet);
  return found;
}

/** Marks the item of a sheet the rules are to read for one of their numbers, besides those it is read for already. */
export function markRulesField(element: DataElement, field: RulesField): void {
  const marks = marksOn(element);
  if (!marks.includes(field)) element.setAttribute(DataElementAttribute.RULES_FIELD, [...marks, field].join(' '));
}

/** Has the rules read an item of a sheet for one of their numbers no longer. */
export function unmarkRulesField(element: DataElement, field: RulesField): void {
  const marks = marksOn(element);
  const left = marks.filter((one) => one !== field);
  if (left.length === marks.length) return;
  if (left.length > 0) element.setAttribute(DataElementAttribute.RULES_FIELD, left.join(' '));
  else element.removeAttribute(DataElementAttribute.RULES_FIELD);
}

/** What marks a section of a sheet as written out from the rules, to be written anew when they say otherwise. */
const WRITTEN_BY_RULES = 'section';
/** What marks a section of a sheet as one an adventure gave it, to be taken away as that ends. */
const LENT = 'lent';
type SectionMark = typeof WRITTEN_BY_RULES | typeof LENT;

/** Marks a section of a sheet as one written out from the rules, or as one lent to it by an adventure. */
export function markRulesSection(section: DataElement, as: SectionMark = WRITTEN_BY_RULES): void {
  section.setAttribute(DataElementAttribute.RULES_FIELD, as);
}

/** The sections of a piece's sheet written out from the rules, or those lent to it by an adventure, by their marks. */
export function rulesSectionsOf(
  piece: Pick<GameCharacter, 'detailDataElement'>,
  as: SectionMark = WRITTEN_BY_RULES
): DataElement[] {
  return (piece.detailDataElement?.children ?? []).filter(
    (child): child is DataElement =>
      child instanceof DataElement && child.getAttribute(DataElementAttribute.RULES_FIELD) === as
  );
}

function marksOn(element: DataElement): RulesField[] {
  const marks = element.getAttribute(DataElementAttribute.RULES_FIELD);
  return marks && marks !== WRITTEN_BY_RULES && marks !== LENT ? (marks.split(' ') as RulesField[]) : [];
}
