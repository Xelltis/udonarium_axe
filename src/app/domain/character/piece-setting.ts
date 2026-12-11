import { KOMA_IMAGE_SECTION, PORTRAIT_POSITION_SECTION } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';

/**
 * Whether an item is one of the settings a sheet keeps of the piece itself, under the sections that
 * say where its portrait stands and which of its pictures it shows. They are numbers on the sheet,
 * but no part of what the game plays with.
 */
export function isPieceSetting(element: DataElement): boolean {
  for (let parent = element.parent; parent instanceof DataElement; parent = parent.parent) {
    const section = parent.name === PORTRAIT_POSITION_SECTION || parent.name === KOMA_IMAGE_SECTION;
    if (section && parent.parent instanceof DataElement && parent.parent.name === 'detail') return true;
  }
  return false;
}
