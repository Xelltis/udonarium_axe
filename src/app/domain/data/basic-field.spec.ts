import { GameCharacter } from '@axe/domain/character/game-character';
import { basicFieldLabelKey } from '@axe/domain/data/basic-field';
import { DataElement } from '@axe/domain/data/data-element';
import { TextNote } from '@axe/domain/tabletop/text-note';

describe('basicFieldLabelKey', () => {
  let character: GameCharacter;
  let note: TextNote;

  beforeEach(() => {
    character = GameCharacter.create('見張り', 1, '');
    note = TextNote.create('メモ', '本文');
  });

  afterEach(() => {
    character.destroy();
    note.destroy();
  });

  function basic(object: GameCharacter | TextNote, name: string): DataElement {
    return object.commonDataElement!.getFirstElementByName(name)!;
  }

  it('gives the word for each field the app puts in a piece’s basic section', () => {
    expect(basicFieldLabelKey(basic(character, 'name'))).toBe('feature.dataElement.basicField.name');
    expect(basicFieldLabelKey(basic(character, 'size'))).toBe('feature.dataElement.basicField.size');
  });

  it('gives the word for the fields of a shared note’s basic section as well', () => {
    expect(basicFieldLabelKey(basic(note, 'title'))).toBe('feature.dataElement.basicField.title');
    expect(basicFieldLabelKey(basic(note, 'text'))).toBe('feature.dataElement.basicField.text');
    expect(basicFieldLabelKey(basic(note, 'fontsize'))).toBe('feature.dataElement.basicField.fontsize');
  });

  it('gives none for a field put in the basic section under a name of its own', () => {
    const own = DataElement.create('通り名', '', {});
    character.commonDataElement!.appendChild(own);

    expect(basicFieldLabelKey(own)).toBeNull();
  });

  it('gives none for a field of the details, though it has the name of a basic one', () => {
    const section = DataElement.create('common', '', {});
    const size = DataElement.create('size', 3, {});
    section.appendChild(size);
    character.detailDataElement!.appendChild(section);

    expect(basicFieldLabelKey(size)).toBeNull();
  });

  it('gives none for a field standing in no object', () => {
    const loose = DataElement.create('common', '', {});
    const size = DataElement.create('size', 3, {});
    loose.appendChild(size);

    expect(basicFieldLabelKey(size)).toBeNull();
    loose.destroy();
  });
});
