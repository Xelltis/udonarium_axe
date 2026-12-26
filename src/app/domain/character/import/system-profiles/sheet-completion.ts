import { ImportedCharacter } from '@axe/domain/character/import/imported-character';
import { addSections, SheetLayout, SheetReading, SheetReads } from '@axe/domain/character/import/sheet-layout';
import { putNumbers, SheetNumbers } from '@axe/domain/character/import/sheet-numbers';

/**
 * Puts a sheet on its character: the numbers of its system, and then everything nothing has spoken for yet,
 * laid out and headed as the sheet's own page has it.
 *
 * A profile and the numbers of a system say what only somebody who knows it could: what is rolled and how.
 * The rest of the sheet is the person's all the same, so nothing they filled in is left behind for not having
 * been asked for.
 */
export function completeFromSheet(
  character: ImportedCharacter,
  data: Record<string, unknown>,
  layout: SheetLayout,
  reads?: SheetReads,
  numbers?: SheetNumbers
): ImportedCharacter {
  const taken = numbers ? putNumbers(character, new SheetReading(data, layout), numbers) : new Set<string>();
  const rest = new SheetReading(data, layout, (key) => taken.has(key) || (reads?.has(key) ?? false));
  character.sections = addSections(character.sections, rest.sections());
  return character;
}
