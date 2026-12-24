import { GameCharacter } from '@axe/domain/character/game-character';
import { firstMarkedGauge } from '@axe/domain/character/piece-gauge';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
} from '@axe/domain/data/data-element';

/** What a part lives by, as its sheet holds it: the name of the resource, what is left and all of it. */
export interface PartLife {
  readonly name: string;
  readonly now: number;
  readonly max: number;
}

/** The name of what a part lives by where its body marks no resource of its own to name it after. */
const LIFE_NAME = 'HP';
const LIFE_SECTION = 'リソース';
const LIFE_GROUP = '基本';

/**
 * Makes a piece to be a part of another, with a sheet that holds no more than a part needs: its name,
 * its size and picture, and what it lives by, shown on the piece, where that is given.
 */
export function createPartPiece(
  name: string,
  size: number,
  imageIdentifier: string,
  life: PartLife | null
): GameCharacter {
  const part = new GameCharacter();
  part.createDataElements();
  part.initialize();

  const picture = part.imageDataElement?.getFirstElementByName('imageIdentifier');
  if (picture) picture.value = imageIdentifier;
  const common = part.commonDataElement!;
  common.appendChild(DataElement.create('name', name, {}, `name_${part.identifier}`));
  common.appendChild(DataElement.create('size', size, {}, `size_${part.identifier}`));
  common.appendChild(DataElement.create('altitude', 0, {}, `altitude_${part.identifier}`));
  if (life) giveLife(part, life);

  const palette = new ChatPalette(`ChatPalette_${part.identifier}`);
  palette.setPalette('');
  palette.initialize();
  part.appendChild(palette);
  part.addExtendData();
  return part;
}

/** The resource a part lives by, the first its sheet marks to show on the piece; null where it marks none. */
export function lifeElementOf(part: GameCharacter): DataElement | null {
  const root = part.detailDataElement ?? null;
  const gauge = firstMarkedGauge(root);
  return gauge && root
    ? (root.getElementsByName(gauge.name).find((one) => one.identifier === gauge.identifier) ?? null)
    : null;
}

/** What the parts of a body are said to live by: the name of the resource the body itself is marked to live by. */
export function lifeNameFor(body: GameCharacter): string {
  return firstMarkedGauge(body.detailDataElement ?? null)?.name ?? LIFE_NAME;
}

/** Gives a part that marks no resource one to live by, shown on the piece as a gauge. */
export function giveLife(part: GameCharacter, life: PartLife): void {
  const root = part.detailDataElement;
  if (!root) return;
  const group = ensureUnder(
    ensureUnder(root, LIFE_SECTION, DataElementRole.SECTION),
    LIFE_GROUP,
    DataElementRole.GROUP
  );
  group.appendChild(
    DataElement.create(life.name, life.max, {
      [DataElementAttribute.ROLE]: DataElementRole.FIELD,
      [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
      [DataElementAttribute.PIECE_GAUGE]: 'true',
      [DataElementAttribute.CHANGE_EFFECT]: 'true',
      [DataElementAttribute.CHANGE_SOUND]: 'true',
      type: DataElementType.NUMBER_RESOURCE,
      currentValue: String(life.now),
    })
  );
}

function ensureUnder(parent: DataElement, name: string, role: string): DataElement {
  const found = parent.children.find(
    (child): child is DataElement => child instanceof DataElement && child.getAttribute('name') === name
  );
  if (found) return found;
  const made = DataElement.create(name, '', { [DataElementAttribute.ROLE]: role });
  parent.appendChild(made);
  return made;
}
