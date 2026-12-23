import { DEFAULT_SAMPLE_WALK_CELLS } from '@axe/domain/character/character-template-factory';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
} from '@axe/domain/data/data-element';

/**
 * Makes a piece as `GameCharacter.create` does, but with a sheet that keeps of the sample one only what the table goes
 * by: its HP and MP and how many cells it walks, each in the group and under the name it has there. The rest of the
 * sample sheet, its tables of skills above all, puts over two hundred things more in the room for every piece.
 */
export function plainPiece(name: string, size = 1, imageIdentifier = ''): GameCharacter {
  const piece = new GameCharacter();
  piece.createDataElements();
  piece.imageDataElement!.getFirstElementByName('imageIdentifier')!.value = imageIdentifier;
  const { identifier } = piece;

  const common = piece.commonDataElement!;
  for (const [field, value] of Object.entries({ name, size, altitude: 0 })) {
    common.appendChild(DataElement.create(field, value, {}, `${field}_${identifier}`));
  }

  const resources = groupOf(piece, 'リソース');
  for (const [field, full] of Object.entries({ HP: 200, MP: 100 })) {
    const attributes = {
      [DataElementAttribute.ROLE]: DataElementRole.FIELD,
      [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
      [DataElementAttribute.PIECE_GAUGE]: 'true',
      [DataElementAttribute.CHANGE_EFFECT]: 'true',
      [DataElementAttribute.CHANGE_SOUND]: 'true',
      type: DataElementType.NUMBER_RESOURCE,
      currentValue: `${full}`,
    };
    resources.appendChild(DataElement.create(field, full, attributes, `${field}_${identifier}`));
  }

  const attributes = {
    [DataElementAttribute.ROLE]: DataElementRole.FIELD,
    [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.NUMBER,
    [DataElementAttribute.UNIT]: 'マス',
    [DataElementAttribute.MIN]: '0',
    [DataElementAttribute.MAX]: '100',
  };
  const walk = DataElement.create('移動', DEFAULT_SAMPLE_WALK_CELLS, attributes, `移動${identifier}`);
  groupOf(piece, '能力').appendChild(walk);

  piece.addExtendData();
  return piece;
}

/** Puts a section on a piece's sheet with a group in it, called `基本` as on the sample sheet, and answers the group. */
function groupOf(piece: GameCharacter, name: string): DataElement {
  const { identifier } = piece;
  const role = (is: string) => ({ [DataElementAttribute.ROLE]: is });
  const section = DataElement.create(name, '', role(DataElementRole.SECTION), `${name}${identifier}`);
  const group = DataElement.create('基本', '', role(DataElementRole.GROUP), `${name}基本${identifier}`);
  piece.detailDataElement!.appendChild(section);
  section.appendChild(group);
  return group;
}
