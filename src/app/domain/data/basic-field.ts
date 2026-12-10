import { DataElement } from '@axe/domain/data/data-element';

/**
 * The keys of the words the fields the app itself puts in an object's basic section are shown
 * under, by the name each is kept and referred to by.
 */
const BASIC_FIELD_LABEL_KEYS: ReadonlyMap<string, string> = new Map([
  ['name', 'feature.dataElement.basicField.name'],
  ['size', 'feature.dataElement.basicField.size'],
  ['altitude', 'feature.dataElement.basicField.altitude'],
  ['width', 'feature.dataElement.basicField.width'],
  ['height', 'feature.dataElement.basicField.height'],
  ['depth', 'feature.dataElement.basicField.depth'],
  ['length', 'feature.dataElement.basicField.length'],
  ['text', 'feature.dataElement.basicField.text'],
  ['title', 'feature.dataElement.basicField.title'],
  ['fontsize', 'feature.dataElement.basicField.fontsize'],
  ['fontcolor', 'feature.dataElement.basicField.fontcolor'],
  ['color', 'feature.dataElement.basicField.color'],
]);

/**
 * The key of the word a field of an object's basic section is shown under, for one of the fields
 * the app itself puts there; null for any other field, and for a field anywhere else, as a
 * section of the object's details, which are shown under the names they are given.
 *
 * Only the word shown changes: the field keeps its name, which is what a chat palette or a formula
 * refers to it by.
 */
export function basicFieldLabelKey(element: DataElement): string | null {
  if (!isBasicSection(element.parent)) return null;
  return BASIC_FIELD_LABEL_KEYS.get(element.name) ?? null;
}

/** Whether the node is an object's basic section: the section named `common` right under its data. */
function isBasicSection(node: unknown): boolean {
  if (!(node instanceof DataElement) || node.name !== 'common') return false;
  const data = node.parent;
  return data instanceof DataElement && !(data.parent instanceof DataElement);
}
